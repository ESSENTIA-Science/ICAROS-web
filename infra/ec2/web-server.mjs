// ICAROS public web on EC2 (container entry point).
//
// Replaces infra/g/server-wrapper.mjs (OpenNext Lambda). The same snapshot pointer protocol:
//   s3://<SNAPSHOT_BUCKET>/control/g-pointer.json -> { version, key, sha256 }
// Next.js standalone reads the selected snapshot through ICAROS_RUNTIME_POINTER (a local file
// holding { path, sha256 }), so pages never touch S3 or the database on a request.
//
// Control plane (docker network only, Bearer ICAROS_WEB_INTERNAL_TOKEN), called by icaros-api:
//   POST /preflight { snapshot }  download + verify SHA-256 + validate the snapshot contract
//   POST /activate                re-read the pointer; when it moved, switch and revalidate every page
// The pointer is also polled, so a missed activation heals within ICAROS_POINTER_POLL_MS.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SHA = /^[a-f0-9]{64}$/
const MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024

export function parsePointer(value) {
  const pointer = typeof value === 'string' ? JSON.parse(value) : value
  if (!pointer || typeof pointer !== 'object' || Array.isArray(pointer) ||
      Object.keys(pointer).some(key => !['version', 'key', 'sha256'].includes(key)) ||
      !Number.isSafeInteger(pointer.version) || pointer.version < 1 || !SHA.test(pointer.sha256 ?? '') ||
      pointer.key !== `snapshots/v${pointer.version}/${pointer.sha256}.json`) throw new Error('Invalid snapshot pointer')
  return { version: pointer.version, key: pointer.key, sha256: pointer.sha256 }
}

/** Snapshot selection state; storage and validation are injected so tests stay offline. */
export function createSnapshotRuntime({ dataDir, getObject, validate, revalidate, log = () => {} }) {
  mkdirSync(dataDir, { recursive: true })
  const pointerFile = join(dataDir, 'pointer.json')
  const fileFor = sha => join(dataDir, `snapshot-${sha}.json`)
  let current = null
  const verified = new Set()

  async function load(pointer) {
    if (verified.has(pointer.sha256)) return fileFor(pointer.sha256)
    const bytes = await getObject(pointer.key)
    if (!bytes || bytes.length < 1 || bytes.length > MAX_SNAPSHOT_BYTES) throw new Error('Invalid snapshot object')
    if (createHash('sha256').update(bytes).digest('hex') !== pointer.sha256) throw new Error('Snapshot SHA-256 mismatch')
    const file = fileFor(pointer.sha256)
    writeFileSync(`${file}.next`, bytes)
    renameSync(`${file}.next`, file)
    try { await validate(file, pointer.sha256) } catch (error) { rmSync(file, { force: true }); throw error }
    verified.add(pointer.sha256)
    return file
  }

  function prune() {
    const keep = new Set([current?.sha256].filter(Boolean))
    for (const name of readdirSync(dataDir)) {
      const match = /^snapshot-([a-f0-9]{64})\.json$/.exec(name)
      if (match && !keep.has(match[1])) { rmSync(join(dataDir, name), { force: true }); verified.delete(match[1]) }
    }
  }

  return {
    current: () => current,
    pointerFile,
    async preflight(candidate) {
      const pointer = parsePointer(candidate)
      await load(pointer)
      return { ok: true, sha256: pointer.sha256 }
    },
    async activate(next, { notify = true } = {}) {
      const pointer = parsePointer(next)
      if (current && current.sha256 === pointer.sha256) return { ok: true, sha256: pointer.sha256, changed: false }
      if (current && pointer.version < current.version) throw new Error('Refusing an older snapshot pointer')
      const file = await load(pointer)
      writeFileSync(`${pointerFile}.next`, JSON.stringify({ path: file, sha256: pointer.sha256 }))
      renameSync(`${pointerFile}.next`, pointerFile)
      const previous = current
      current = pointer
      log({ event: 'snapshot.activated', version: pointer.version, previous: previous?.version ?? null })
      if (notify) await revalidate()
      prune()
      return { ok: true, sha256: pointer.sha256, changed: true }
    },
  }
}

function authorized(header, token) {
  const expected = Buffer.from(`Bearer ${token}`)
  const actual = Buffer.from(header ?? '')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function createControlServer({ runtime, readPointer, token, log = () => {} }) {
  if (!token || token.length < 32) throw new Error('ICAROS_WEB_INTERNAL_TOKEN must be at least 32 characters')
  return createServer(async (request, response) => {
    const send = (status, body) => response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(body))
    try {
      if (request.method === 'GET' && request.url === '/healthz') return send(runtime.current() ? 200 : 503, { ok: !!runtime.current() })
      if (request.method !== 'POST' || !authorized(request.headers.authorization, token)) return send(404, { ok: false })
      const chunks = []
      let size = 0
      for await (const chunk of request) { size += chunk.length; if (size > 4096) return send(413, { ok: false }); chunks.push(chunk) }
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
      if (request.url === '/preflight') return send(200, await runtime.preflight(body.snapshot))
      if (request.url === '/activate') return send(200, await runtime.activate(await readPointer()))
      return send(404, { ok: false })
    } catch (error) {
      log({ event: 'control.failure', path: request.url, message: error instanceof Error ? error.message : 'error' })
      return send(409, { ok: false })
    }
  })
}

async function main() {
  const { GetObjectCommand, S3Client } = await import('@aws-sdk/client-s3')
  const { loadAndValidateSnapshot } = await import(process.env.ICAROS_SNAPSHOT_CONTRACT ?? './contract/apps/web/scripts/snapshot-contract.mjs')
  const bucket = process.env.SNAPSHOT_BUCKET
  const token = process.env.ICAROS_WEB_INTERNAL_TOKEN
  const fastpath = process.env.ICAROS_FASTPATH_SECRET
  const port = Number(process.env.PORT ?? 3000)
  const controlPort = Number(process.env.ICAROS_CONTROL_PORT ?? 3001)
  const publicRoot = process.env.ICAROS_PUBLIC_ROOT ?? '/app/apps/web/public'
  if (!bucket || !fastpath) throw new Error('SNAPSHOT_BUCKET and ICAROS_FASTPATH_SECRET are required')
  const log = event => console.info(JSON.stringify(event))
  const s3 = new S3Client({})
  const getObject = async key => {
    const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
    return result.Body ? Buffer.from(await result.Body.transformToByteArray()) : null
  }
  const readPointer = async () => parsePointer((await getObject('control/g-pointer.json')).toString('utf8'))
  let nextReady = false
  const revalidate = async () => {
    if (!nextReady) return
    const response = await fetch(`http://127.0.0.1:${port}/icaros-internal/revalidate/`, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-fastpath-secret': fastpath },
      body: JSON.stringify({ paths: ['/'] }), signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`Revalidation failed: ${response.status}`)
  }
  const runtime = createSnapshotRuntime({ dataDir: process.env.ICAROS_DATA_DIR ?? '/data', getObject,
    validate: (file, sha) => { loadAndValidateSnapshot(file, sha, publicRoot) }, revalidate, log })

  // 1. Select the current publication before Next.js serves anything.
  await runtime.activate(await readPointer(), { notify: false })
  process.env.ICAROS_RUNTIME_POINTER = runtime.pointerFile
  delete process.env.ICAROS_SNAPSHOT
  delete process.env.ICAROS_SNAPSHOT_SHA256

  // 2. Start Next.js standalone in this process.
  process.env.PORT = String(port)
  process.env.HOSTNAME = process.env.HOSTNAME ?? '0.0.0.0'
  await import(process.env.ICAROS_NEXT_SERVER ?? '/app/apps/web/server.js')
  for (let i = 0; i < 60 && !nextReady; i++) {
    try { nextReady = (await fetch(`http://127.0.0.1:${port}/public-version/`)).ok } catch { /* starting */ }
    if (!nextReady) await new Promise(resolve => setTimeout(resolve, 500))
  }
  // Pages prerendered at build time came from the build snapshot; drop them for the selected one.
  await revalidate().catch(error => log({ event: 'snapshot.revalidate.failed', message: error.message }))

  // 3. Control plane and pointer polling.
  createControlServer({ runtime, readPointer, token, log }).listen(controlPort, '0.0.0.0')
  const poll = Number(process.env.ICAROS_POINTER_POLL_MS ?? 60_000)
  setInterval(() => {
    readPointer().then(pointer => runtime.activate(pointer))
      .catch(error => log({ event: 'snapshot.poll.failed', message: error.message }))
  }, poll).unref()
  log({ event: 'web.ready', version: runtime.current()?.version })
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch(error => {
    console.error(JSON.stringify({ event: 'web.start.failed', message: error instanceof Error ? error.message : 'error' }))
    process.exit(1)
  })
}
