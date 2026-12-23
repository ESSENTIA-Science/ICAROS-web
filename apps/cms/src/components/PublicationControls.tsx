import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api/client'
import {
  completeCmsPublication, failCmsPublication, flushCmsChanges, getCmsChanges,
  hasUnpublishedChanges, startCmsPublication, useCmsChanges,
} from '../lib/cmsChanges'

export function warnBeforeLeaving(event: BeforeUnloadEvent, posting = false) {
  if (!posting && !hasUnpublishedChanges()) return
  event.preventDefault()
  event.returnValue = ''
}

type PollIo = {
  isCancelled: () => boolean
  setMessage: (message: string) => void
  setError: (error: string) => void
  onSessionExpired?: () => void
}

export async function checkPublicationJob(jobId: string, io: PollIo) {
  try {
    const job = await api.publishStatus(jobId)
    if (io.isCancelled()) return
    if (job.state === 'published') {
      completeCmsPublication(jobId)
      io.setMessage('변경사항이 사이트에 반영되었습니다.')
      io.setError('')
    } else if (job.state === 'failed') {
      failCmsPublication(jobId)
      io.setError(job.failureMessage || '반영에 실패했습니다. 변경사항은 저장되어 있습니다. 다시 시도해 주세요.')
    }
  } catch (cause) {
    if (io.isCancelled()) return
    if (cause instanceof ApiError && cause.status === 404) {
      // The job no longer exists; keep the page from reporting "반영 중" forever.
      failCmsPublication(jobId)
      io.setError('반영 작업을 찾을 수 없습니다. 다시 반영해 주세요.')
    } else if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      // Keep jobId so polling resumes after the user signs in again.
      io.onSessionExpired?.()
    } else io.setError(cause instanceof Error ? cause.message : '반영 상태를 확인하지 못했습니다. 페이지를 유지하고 기다려 주세요.')
  }
}

/** Edits reach the public site on their own (MSC style): once autosave settles, reflect after a short quiet period. */
export const AUTO_REFLECT_DELAY_MS = 2000
export function shouldAutoReflect(state: { revision: number; publishedRevision: number; ownUnpublished: boolean; pending: number; errors: readonly unknown[]; jobId: string | null },
  posting: boolean, lastAttemptRevision: number | null) {
  return !posting && state.ownUnpublished && state.jobId === null && state.pending === 0 && state.errors.length === 0 &&
    state.revision > state.publishedRevision && state.revision !== lastAttemptRevision
}

type StatusState = { revision: number; publishedRevision: number; pending: number; errors: readonly unknown[]; jobId: string | null }

/** Top bar wording, matching the MSC CMS save states. A failed reflect is the only state that needs the admin. */
export function publicationStatusLabel(state: StatusState, posting: boolean, reflectError: string) {
  if (posting || state.jobId !== null) return '사이트 반영 중'
  if (state.errors.length) return '저장 실패, 다시 시도'
  if (state.pending) return '저장 중'
  if (reflectError) return '반영 실패'
  return state.revision > state.publishedRevision ? '저장됨 · 곧 사이트에 반영' : '저장됨'
}

/** Status line plus, only after a failed reflect, a retry. There is no save button: edits save themselves. */
export function PublicationStatus({ label, error, onRetry, busy = false }: { label: string; error: string; onRetry?: () => void; busy?: boolean }) {
  return <div className="publicationControls">
    <span role="status" className="publicationStatus">{label}</span>
    {onRetry && <button className="primary" type="button" disabled={busy} onClick={onRetry}>다시 반영</button>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </div>
}

export default function PublicationControls({ onSessionExpired }: { onSessionExpired?: () => void } = {}) {
  const changes = useCmsChanges()
  const [posting, setPosting] = useState(false)
  const [, setMessage] = useState('')
  const [error, setError] = useState('')
  // Latest callback via ref so an inline prop does not restart polling on every render.
  const sessionExpired = useRef(onSessionExpired)
  useEffect(() => { sessionExpired.current = onSessionExpired })
  const demo = import.meta.env.VITE_ICAROS_DEMO === '1'
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => warnBeforeLeaving(event, posting)
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [posting])
  useEffect(() => {
    if (!changes.jobId) return
    const jobId = changes.jobId
    let cancelled = false
    let checking = false
    const check = async () => {
      if (checking) return
      checking = true
      try { await checkPublicationJob(jobId, { isCancelled: () => cancelled, setMessage, setError, onSessionExpired: () => sessionExpired.current?.() }) }
      finally { checking = false }
    }
    void check()
    const timer = window.setInterval(() => void check(), 4000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [changes.jobId])

  // One automatic attempt per revision; a failure waits for the next edit or the retry button.
  const lastAutoRevision = useRef<number | null>(null)
  const reflectRef = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    if (demo || !shouldAutoReflect(changes, posting, lastAutoRevision.current)) return
    const revision = changes.revision
    const timer = window.setTimeout(() => {
      lastAutoRevision.current = revision
      void reflectRef.current()
    }, AUTO_REFLECT_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [changes, posting, demo])

  async function reflectChanges() {
    if (posting || changes.jobId || demo) return
    setPosting(true); setError(''); setMessage('')
    try {
      await flushCmsChanges()
      const captured = getCmsChanges()
      const revision = captured.revision
      const settings = await api.list('site')
      const trigger = settings.find(setting => setting.id === 'donation.current') ?? settings[0]
      if (!trigger) throw new Error('사이트 설정이 없어 반영을 요청할 수 없습니다.')
      // Keep retries stable when the response is lost, without reusing a prior successful build.
      const key = `icaros:cms:reflect:${revision}:${trigger.version}`
      const idempotencyKey = sessionStorage.getItem(key) ?? crypto.randomUUID()
      sessionStorage.setItem(key, idempotencyKey)
      const job = await api.publish('site', trigger.id, trigger.version, idempotencyKey, 'all')
      startCmsPublication(job.id, revision, key, captured.counters)
      if (job.state === 'published') {
        completeCmsPublication(job.id)
        sessionStorage.removeItem(key)
        setMessage('변경사항이 사이트에 반영되었습니다.')
      } else if (job.state === 'failed') {
        failCmsPublication(job.id)
        sessionStorage.removeItem(key)
        throw new Error(job.failureMessage || '반영에 실패했습니다. 다시 시도해 주세요.')
      } else setMessage('사이트 반영 중입니다. 보통 몇 초 안에 끝납니다.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : '반영 요청에 실패했습니다.') }
    finally { setPosting(false) }
  }
  useEffect(() => { reflectRef.current = reflectChanges })
  const building = posting || changes.jobId !== null
  const retry = !demo && !building && error !== '' && changes.pending === 0 && changes.errors.length === 0
  return <PublicationStatus label={publicationStatusLabel(changes, posting, error)} error={error}
    onRetry={retry ? () => void reflectChanges() : undefined} busy={building} />
}
