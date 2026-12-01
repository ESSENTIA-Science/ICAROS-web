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

export default function PublicationControls({ onSessionExpired }: { onSessionExpired?: () => void } = {}) {
  const changes = useCmsChanges()
  const [open, setOpen] = useState(false)
  const [posting, setPosting] = useState(false)
  const [message, setMessage] = useState('')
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

  // One automatic attempt per revision; a failure waits for the next edit or the manual button.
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
    setPosting(true); setError(''); setMessage('저장한 내용을 사이트에 반영하는 중입니다.')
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
  const pending = changes.revision > changes.publishedRevision || changes.pending > 0
  return <div className="publicationControls">
    <span role="status" className="publicationStatus">{building ? '사이트 반영 중' : changes.errors.length ? '자동 저장 오류' : changes.pending ? '자동 저장 중…' : pending ? '저장됨 · 곧 사이트에 반영' : '모든 변경사항 반영됨'}</span>
    <button className="primary" type="button" disabled={demo || building} onClick={() => { setOpen(true); setError(''); setMessage('') }}>{building ? '반영 중…' : '지금 반영하기'}</button>
    {open && <div className="publicationBackdrop"><section className="card publicationDialog" role="dialog" aria-modal="true" aria-labelledby="publication-title">
      <h2 id="publication-title">변경사항 반영하기</h2>
      <p>변경사항은 저장 후 자동으로 사이트에 반영됩니다. 자동 반영이 실패했을 때 여기서 다시 반영할 수 있습니다.</p>
      <p>반영은 보통 몇 초 안에 끝납니다. 게시글은 ESSENTIA 커뮤니티에도 함께 공개됩니다.</p>
      <p className="hint">반영 중 추가로 수정한 내용은 다음 반영에 포함됩니다.</p>
      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="actions"><button type="button" disabled={building} onClick={() => setOpen(false)}>{message && !pending ? '닫기' : '취소'}</button><button className="primary" type="button" disabled={building || (message === '변경사항이 사이트에 반영되었습니다.' && !pending)} onClick={() => void reflectChanges()}>{building ? '반영 중…' : '전체 사이트 반영'}</button></div>
    </section></div>}
    {!open && error && <p className="notice error" role="alert">{error}</p>}
  </div>
}
