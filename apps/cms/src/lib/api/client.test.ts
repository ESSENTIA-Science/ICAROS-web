import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from './client'
import { getCmsChanges, noteCmsChange } from '../cmsChanges'
import type { Post, Rocket } from './types'

const rocket: Rocket = {
  id: 'icx-1a', version: '2026-09-30T01:00:00.000000Z', publishState: 'published',
  updatedAt: '2026-09-30T01:00:00Z', name: 'ICX-1A', series: 'A',
  descriptionMd: '기존 설명', maxAltitudeM: '', sizeM: '', payloadKg: '',
}
const post: Post = { id: 'post-1', version: 'v1', publishState: 'draft_saved', updatedAt: '2026-09-30T01:00:00Z', title: '첫 기록', bodyMd: '본문', authorLabel: '관리자', displayDate: '2026-09-30', attachments: [] }

function storage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: key => { values.delete(key) },
    clear: () => { values.clear() },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('admin API client', () => {
  it('saves the full vehicle order and checks the returned order', async () => {
    const second: Rocket = { ...rocket, id: 'icx-2', name: 'ICX-2' }
    const saved = [{ ...second, version: 'v3', sortOrder: 0 }, { ...rocket, version: 'v3', sortOrder: 1 }]
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: saved }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)
    const ordered = [{ id: 'icx-2', version: 'v2' }, { id: 'icx-1a', version: 'v1' }]
    await expect(api.reorderRockets(ordered)).resolves.toEqual(saved)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/content/rockets/order')
    expect(fetcher.mock.calls[0]?.[1].method).toBe('PUT')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ ordered })
    fetcher.mockResolvedValue(new Response(JSON.stringify({ ok: true, data: [...saved].reverse() }), { status: 200 }))
    await expect(api.reorderRockets(ordered)).rejects.toThrow('기체 순서 저장을 확인하지 못했습니다.')
    fetcher.mockResolvedValue(new Response(JSON.stringify({ ok: false, message: 'CONFLICT' }), { status: 409 }))
    await expect(api.reorderRockets(ordered)).rejects.toMatchObject({ status: 409 })
  })
  it('creates the missing donation CTA link setting', async () => {
    const setting = { id: 'donate.cta_href', value: '#contact', version: 'v1', publishState: 'draft_saved', updatedAt: '2026-09-30T01:00:00Z' }
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: setting }), { status: 201 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.createSiteSetting('donate.cta_href', '#contact')).resolves.toEqual(setting)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/content/site')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ id: 'donate.cta_href', value: '#contact' })
  })
  it('creates a post draft with only the accepted fields and returns the CMS post', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: post }), { status: 201 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.createPost('첫 기록', '본문', '2026-09-30', [], 'key-1')).resolves.toEqual(post)
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/content/posts')
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ title: '첫 기록', bodyMd: '본문', displayDate: '2026-09-30', attachments: [], idempotencyKey: 'key-1' })
  })

  it('rejects a malformed post creation receipt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { ...post, authorLabel: undefined } }), { status: 201 })))
    await expect(api.createPost('첫 기록', '본문', '2026-09-30', [], 'key-1')).rejects.toBeInstanceOf(ApiError)
  })

  it('blocks post creation in demo mode before calling fetch', async () => {
    vi.stubEnv('VITE_ICAROS_DEMO', '1')
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    await expect(api.createPost('첫 기록', '본문', '2026-09-30', [], 'key-1')).rejects.toMatchObject({ status: 503 })
    expect(fetcher).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })
  it('reads the server session with same-origin credentials', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { userId: 'admin-1', email: 'admin@example.test' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.session()).resolves.toEqual({ userId: 'admin-1', email: 'admin@example.test', displayName: null })
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/session')
    expect(fetcher.mock.calls[0]?.[1].credentials).toBe('same-origin')
  })

  it('removes another administrator’s local drafts before opening a new session', async () => {
    const localStorage = storage()
    const sessionStorage = storage()
    localStorage.setItem('icaros:cms:draft-owner', 'admin-1')
    localStorage.setItem('icaros:post-create', 'private draft')
    localStorage.setItem('icaros:vehicle-create', 'private vehicle')
    localStorage.setItem('icaros:cms:changes', 'old publication state')
    sessionStorage.setItem('icaros:publish:["posts","post-1","v1"]', 'old-key')
    vi.stubGlobal('window', { localStorage, sessionStorage })
    noteCmsChange()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { userId: 'admin-2', email: 'second@example.test' } }), { status: 200 })))

    await api.session()

    expect(localStorage.getItem('icaros:post-create')).toBeNull()
    expect(localStorage.getItem('icaros:vehicle-create')).toBeNull()
    expect(localStorage.getItem('icaros:cms:changes')).toBeNull()
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.getItem('icaros:cms:draft-owner')).toBe('admin-2')
    expect(getCmsChanges().revision).toBe(0)
  })

  it('keeps a draft when the same administrator resumes the session', async () => {
    const localStorage = storage()
    localStorage.setItem('icaros:cms:draft-owner', 'admin-1')
    localStorage.setItem('icaros:post-create', 'my draft')
    vi.stubGlobal('window', { localStorage, sessionStorage: storage() })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { userId: 'admin-1', email: 'same@example.test' } }), { status: 200 })))

    await api.session()

    expect(localStorage.getItem('icaros:post-create')).toBe('my draft')
  })

  it('clears local drafts after confirmed logout', async () => {
    const localStorage = storage()
    localStorage.setItem('icaros:cms:draft-owner', 'admin-1')
    localStorage.setItem('icaros:post-create', 'private draft')
    vi.stubGlobal('window', { localStorage, sessionStorage: storage() })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { logoutUrl: 'https://login.example.test/logout' } }), { status: 200 })))

    await api.logout()

    expect(localStorage.getItem('icaros:post-create')).toBeNull()
    expect(localStorage.getItem('icaros:cms:draft-owner')).toBeNull()
  })

  it('never reports a failed write as saved', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, error: 'UNAVAILABLE' }), { status: 503 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.save('rockets', rocket.id, rocket.version, { name: '수정', series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '' }))
      .rejects.toMatchObject({ status: 503, message: expect.stringContaining('사용할 수 없습니다') })
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/content/rockets/icx-1a')
    expect(fetcher.mock.calls[0]?.[1].method).toBe('PUT')
    expect(fetcher.mock.calls[0]?.[1].headers['If-Match']).toBe(rocket.version)
  })

  it('creates a private vehicle draft and sends empty specifications as SQL nulls', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { ...rocket, published: false } }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.createVehicle({ id: rocket.id, name: rocket.name, series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '' })).resolves.toMatchObject({ id: rocket.id, published: false })
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/content/rockets')
    expect(fetcher.mock.calls[0]?.[1].method).toBe('POST')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toMatchObject({ id: rocket.id, series: 'A', published: false, maxAltitudeM: null, sizeM: null, payloadKg: null })
  })

  it('reports duplicate vehicle addresses as a conflict', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, message: 'CONFLICT' }), { status: 409 })))
    await expect(api.createVehicle({ id: rocket.id, name: rocket.name, series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '' })).rejects.toMatchObject({ status: 409 })
  })

  it('requires a saved receipt with a new version before updating local content', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { ...rocket, name: '수정', version: 'new-version', publishState: 'draft_saved' } }), { status: 200 })))
    const saved = await api.save('rockets', rocket.id, rocket.version, { name: '수정', series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '' })
    expect(saved).toMatchObject({ name: '수정', version: 'new-version', publishState: 'draft_saved' })
  })

  it('rejects a success response without a confirmed write', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 })))
    await expect(api.save('rockets', rocket.id, rocket.version, { name: '수정', series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '' })).rejects.toBeInstanceOf(ApiError)
  })

  it('sends only content identity and idempotency key to publication API', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { id: 'job-1', state: 'publishing' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(api.publish('rockets', rocket.id, rocket.version, 'key-1')).resolves.toMatchObject({ id: 'job-1', state: 'publishing' })
    expect(fetcher.mock.calls[0]?.[0]).toBe('/api/admin/publish')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ kind: 'rockets', id: rocket.id, version: rocket.version, idempotencyKey: 'key-1' })
  })

  it('requests one full-site publication with the global scope', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { id: 'job-all', state: 'publishing' } }), { status: 202 }))
    vi.stubGlobal('fetch', fetcher)
    await api.publish('site', 'donation.current', 'version-1', 'global-key-1', 'all')
    expect(JSON.parse(fetcher.mock.calls[0]?.[1].body)).toEqual({ kind: 'site', id: 'donation.current', version: 'version-1', idempotencyKey: 'global-key-1', scope: 'all' })
  })

  it.each([
    [403, 'DENIED', '요청 권한이 없거나 세션이 만료되었습니다.'],
    [409, 'CONFLICT', '다른 변경 사항과 충돌했습니다. 새로고침 후 다시 시도해 주세요.'],
    [400, 'MALFORMED', '입력 내용이 API 형식에 맞지 않습니다.'],
    [503, 'UNAVAILABLE', '관리자 API를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'],
  ])('translates server message code %s/%s', async (status, code, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, message: code }), { status })))
    await expect(api.session()).rejects.toMatchObject({ status, message })
  })

  it('rejects malformed publication status instead of treating it as completion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { id: 'job-1', state: 'complete' } }), { status: 200 })))
    await expect(api.publishStatus('job-1')).rejects.toMatchObject({ status: 200, message: '게시 응답 형식이 올바르지 않습니다.' })
  })

  it('rejects publication status for a different job', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, data: { id: 'job-2', state: 'published' } }), { status: 200 })))
    await expect(api.publishStatus('job-1')).rejects.toMatchObject({ status: 200, message: '게시 응답 형식이 올바르지 않습니다.' })
  })
})
