import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PublicationControls, { checkPublicationJob, PublicationStatus, publicationStatusLabel, shouldAutoReflect, warnBeforeLeaving } from './PublicationControls'
import { api, ApiError } from '../lib/api/client'
import { completeCmsPublication, getCmsChanges, noteCmsChange, startCmsPublication } from '../lib/cmsChanges'

it('shows only the saving state at the top, without a save or publish button (MSC style)', () => {
  const html = renderToStaticMarkup(<PublicationControls />)
  expect(html).toContain('role="status"')
  expect(html).not.toContain('<button')
  expect(html).not.toContain('지금 반영하기')
})

it('offers a retry button only after reflecting failed', () => {
  const idle = renderToStaticMarkup(<PublicationStatus label="저장됨" error="" />)
  expect(idle).not.toContain('<button')
  const failed = renderToStaticMarkup(<PublicationStatus label="반영 실패" error="반영에 실패했습니다." onRetry={() => {}} />)
  expect(failed).toContain('>다시 반영</button>')
  expect(failed).toContain('role="alert"')
})

it('labels the top status like the MSC CMS', () => {
  const base = { revision: 2, publishedRevision: 2, pending: 0, errors: [] as unknown[], jobId: null as string | null }
  expect(publicationStatusLabel(base, false, '')).toBe('저장됨')
  expect(publicationStatusLabel({ ...base, pending: 1 }, false, '')).toBe('저장 중')
  expect(publicationStatusLabel({ ...base, errors: ['x'] }, false, '')).toBe('저장 실패, 다시 시도')
  expect(publicationStatusLabel({ ...base, revision: 3 }, false, '')).toBe('저장됨 · 곧 사이트에 반영')
  expect(publicationStatusLabel({ ...base, jobId: 'job' }, false, '')).toBe('사이트 반영 중')
  expect(publicationStatusLabel(base, true, '')).toBe('사이트 반영 중')
  expect(publicationStatusLabel({ ...base, revision: 3 }, false, '반영에 실패했습니다.')).toBe('반영 실패')
})

it('warns before closing with unpublished edits or an outstanding publication request', () => {
  const preventDefault = vi.fn()
  const event = { preventDefault, returnValue: undefined } as unknown as BeforeUnloadEvent
  noteCmsChange()
  warnBeforeLeaving(event)
  expect(preventDefault).toHaveBeenCalledTimes(1)
  startCmsPublication('warning-test', getCmsChanges().revision)
  completeCmsPublication('warning-test')
  preventDefault.mockClear()
  warnBeforeLeaving(event)
  expect(preventDefault).not.toHaveBeenCalled()
  warnBeforeLeaving(event, true)
  expect(preventDefault).toHaveBeenCalledTimes(1)
})

afterEach(() => vi.restoreAllMocks())

function pollIo() {
  return { isCancelled: () => false, setMessage: vi.fn(), setError: vi.fn(), onSessionExpired: vi.fn() }
}

it('settles a vanished job on 404', async () => {
  startCmsPublication('gone-job', getCmsChanges().revision)
  vi.spyOn(api, 'publishStatus').mockRejectedValue(new ApiError('', 404))
  const io = pollIo()
  await checkPublicationJob('gone-job', io)
  // Settling clears jobId, so the top bar can offer 다시 반영.
  expect(getCmsChanges().jobId).toBeNull()
  expect(io.setError).toHaveBeenCalledWith('반영 작업을 찾을 수 없습니다. 다시 반영해 주세요.')
  expect(io.onSessionExpired).not.toHaveBeenCalled()
})

it('hands session expiry to the app on 401/403', async () => {
  for (const status of [401, 403]) {
    const id = `expired-${status}`
    startCmsPublication(id, getCmsChanges().revision)
    vi.spyOn(api, 'publishStatus').mockRejectedValue(new ApiError('', status))
    const io = pollIo()
    await checkPublicationJob(id, io)
    expect(io.onSessionExpired).toHaveBeenCalledTimes(1)
    expect(getCmsChanges().jobId).toBe(id)
    completeCmsPublication(id)
  }
})

it('keeps polling on 503', async () => {
  startCmsPublication('flaky-job', getCmsChanges().revision)
  vi.spyOn(api, 'publishStatus').mockRejectedValue(new ApiError('', 503))
  const io = pollIo()
  await checkPublicationJob('flaky-job', io)
  expect(getCmsChanges().jobId).toBe('flaky-job')
  expect(io.onSessionExpired).not.toHaveBeenCalled()
  completeCmsPublication('flaky-job')
})

it('reflects automatically once autosave settles, once per revision', () => {
  const base = { revision: 3, publishedRevision: 2, ownUnpublished: true, pending: 0, errors: [] as unknown[], jobId: null as string | null }
  expect(shouldAutoReflect(base, false, null)).toBe(true)
  expect(shouldAutoReflect({ ...base, pending: 1 }, false, null)).toBe(false)
  expect(shouldAutoReflect({ ...base, errors: ['x'] }, false, null)).toBe(false)
  expect(shouldAutoReflect({ ...base, jobId: 'job' }, false, null)).toBe(false)
  expect(shouldAutoReflect(base, true, null)).toBe(false)
  expect(shouldAutoReflect({ ...base, ownUnpublished: false }, false, null)).toBe(false)
  expect(shouldAutoReflect({ ...base, publishedRevision: 3 }, false, null)).toBe(false)
  expect(shouldAutoReflect(base, false, 3)).toBe(false)
  expect(shouldAutoReflect({ ...base, revision: 4 }, false, 3)).toBe(true)
})
