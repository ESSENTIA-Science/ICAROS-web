import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createControlServer, createSnapshotRuntime, parsePointer } from './web-server.mjs'

const snapshot = version => Buffer.from(JSON.stringify({ version: String(version) }))
const pointerFor = version => {
  const sha256 = createHash('sha256').update(snapshot(version)).digest('hex')
  return { version, key: `snapshots/v${version}/${sha256}.json`, sha256 }
}

function fixture({ validate = () => {} } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'icaros-web-'))
  const objects = new Map([1, 2, 3].map(v => [pointerFor(v).key, snapshot(v)]))
  let revalidations = 0
  const runtime = createSnapshotRuntime({ dataDir, getObject: async key => objects.get(key) ?? null, validate,
    revalidate: async () => { revalidations++ } })
  return { dataDir, objects, runtime, revalidations: () => revalidations }
}

test('pointer must name its own versioned, hashed key', () => {
  assert.deepEqual(parsePointer(pointerFor(2)), pointerFor(2))
  assert.throws(() => parsePointer({ ...pointerFor(2), version: 3 }), /Invalid snapshot pointer/)
  assert.throws(() => parsePointer({ ...pointerFor(2), extra: 1 }), /Invalid snapshot pointer/)
})

test('activation writes the runtime pointer, revalidates once per change and prunes old snapshots', async () => {
  const f = fixture()
  await f.runtime.activate(pointerFor(1), { notify: false })
  const first = JSON.parse(readFileSync(f.runtime.pointerFile, 'utf8'))
  assert.equal(first.sha256, pointerFor(1).sha256)
  assert.equal(f.revalidations(), 0)
  assert.equal((await f.runtime.activate(pointerFor(1))).changed, false)
  assert.equal((await f.runtime.activate(pointerFor(2))).changed, true)
  assert.equal(f.revalidations(), 1)
  assert.deepEqual(readdirSync(f.dataDir).filter(n => n.startsWith('snapshot-')), [`snapshot-${pointerFor(2).sha256}.json`])
  await assert.rejects(f.runtime.activate(pointerFor(1)), /older snapshot/)
})

test('a snapshot that fails hashing or the contract is never selected', async () => {
  const f = fixture({ validate: () => { throw new Error('contract') } })
  await assert.rejects(f.runtime.preflight(pointerFor(1)), /contract/)
  assert.equal(f.runtime.current(), null)
  const g = fixture()
  g.objects.set(pointerFor(2).key, Buffer.from('tampered'))
  await assert.rejects(g.runtime.activate(pointerFor(2)), /SHA-256 mismatch/)
  assert.equal(g.runtime.current(), null)
})

test('control server requires the internal bearer token', async () => {
  const f = fixture()
  await f.runtime.activate(pointerFor(1), { notify: false })
  const token = 'x'.repeat(40)
  const server = createControlServer({ runtime: f.runtime, readPointer: async () => pointerFor(3), token })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    assert.equal((await fetch(`${base}/activate`, { method: 'POST' })).status, 404)
    const preflight = await fetch(`${base}/preflight`, { method: 'POST', headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ snapshot: pointerFor(2) }) })
    assert.deepEqual(await preflight.json(), { ok: true, sha256: pointerFor(2).sha256 })
    const activate = await fetch(`${base}/activate`, { method: 'POST', headers: { authorization: `Bearer ${token}` } })
    assert.equal((await activate.json()).sha256, pointerFor(3).sha256)
    assert.equal((await fetch(`${base}/healthz`)).status, 200)
  } finally { server.close() }
})
