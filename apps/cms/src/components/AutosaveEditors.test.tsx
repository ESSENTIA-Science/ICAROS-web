import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import type { Post, Rocket } from '../lib/api/types'

// Exercise component callbacks and rerenders without adding a DOM dependency.
const harness = vi.hoisted(() => ({ cells: [] as unknown[], cursor: 0, effects: [] as (() => void)[], autosave: null as null | {
  key: string; dirty: boolean; enabled?: boolean; fingerprint?: string; save: () => Promise<void>
}, flush: vi.fn(), globalFlush: vi.fn() }))
vi.mock('react', async original => {
  const react = await original<typeof import('react')>()
  return { ...react,
    useState: <T,>(initial: T | (() => T)) => {
      const index = harness.cursor++
      if (!(index in harness.cells)) harness.cells[index] = typeof initial === 'function' ? (initial as () => T)() : initial
      return [harness.cells[index], (value: T | ((previous: T) => T)) => {
        harness.cells[index] = typeof value === 'function' ? (value as (previous: T) => T)(harness.cells[index] as T) : value
      }]
    },
    useRef: <T,>(value: T) => {
      const index = harness.cursor++
      if (!(index in harness.cells)) harness.cells[index] = { current: value }
      return harness.cells[index]
    },
    useEffect: (effect: () => void, deps: unknown[]) => {
      const index = harness.cursor++
      const previous = harness.cells[index] as unknown[] | undefined
      if (!previous || deps.some((value, at) => !Object.is(value, previous[at]))) { harness.cells[index] = deps; harness.effects.push(effect) }
    },
    useCallback: <T,>(callback: T, deps: unknown[]) => {
      const index = harness.cursor++
      const previous = harness.cells[index] as { deps: unknown[]; callback: T } | undefined
      if (!previous || deps.some((value, at) => !Object.is(value, previous.deps[at]))) harness.cells[index] = { callback, deps }
      return (harness.cells[index] as { callback: T }).callback
    },
  }
})
vi.mock('../lib/useAutosave', () => ({ useAutosave: (options: typeof harness.autosave) => {
  harness.autosave = options
  return { status: 'idle', error: '', flush: harness.flush, reset: vi.fn() }
} }))
vi.mock('../lib/cmsChanges', () => ({ flushCmsChanges: harness.globalFlush, noteCmsChange: vi.fn() }))
vi.mock('./MarkdownField', () => ({ default: () => null }))
vi.mock('./ImagePreview', () => ({ default: () => null }))
vi.mock('./Editor', () => ({ default: () => null }))
vi.mock('./PostAttachments', () => ({ default: () => null, koreaToday: () => '2026-10-03' }))
vi.mock('../lib/api/client', () => ({ api: { list: vi.fn(), save: vi.fn(), createPost: vi.fn(), createVehicle: vi.fn(), reorderRockets: vi.fn(), createSiteSetting: vi.fn() } }))
vi.mock('../lib/api/resources', () => ({ resourcesApi: { list: vi.fn(), vehicleMedia: vi.fn(), saveVehicleMedia: vi.fn(), upload: vi.fn() } }))
import { api } from '../lib/api/client'
import { resourcesApi } from '../lib/api/resources'
import PostCreate from './PostCreate'
import VehicleCreate from './VehicleCreate'
import VehicleMediaEditor from './VehicleMediaEditor'
import DonationThanksEditor from './DonationThanksEditor'
import Editor from './Editor'
import { onSessionExpired } from '../lib/sessionRecovery'
import type { SiteContent } from '../lib/api/types'

function render(component: () => ReactNode) {
  harness.cursor = 0
  const tree = component()
  const effects = harness.effects.splice(0)
  effects.forEach(effect => effect())
  return tree
}
type Element = ReactElement<Record<string, unknown>>
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement<Record<string, unknown>>(node)) return []
  return [node, ...elements(node.props.children as ReactNode)]
}
function input(tree: ReactNode, value: string) { return elements(tree).find(node => node.type === 'input' && node.props.value === value)! }
function change(node: Element, value: string) { (node.props.onChange as (event: { target: { value: string } }) => void)({ target: { value } }) }
function button(tree: ReactNode, text: string) { return elements(tree).find(node => node.type === 'button' && node.props.children === text)! }
function click(node: Element) { (node.props.onClick as () => void)() }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }
async function settle() { for (let index = 0; index < 8; index++) await Promise.resolve() }
const base = { version: 'v1', updatedAt: 'now', publishState: 'draft_saved' as const }
const post: Post = { ...base, id: 'post-1', title: '제목', bodyMd: '본문', authorLabel: '작성자', displayDate: '2026-10-03', attachments: [] }
const vehicle: Rocket = { ...base, id: 'raon', name: 'RAON', series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '', published: false }

afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  vi.clearAllMocks()
  harness.cells = []; harness.cursor = 0; harness.effects = []; harness.autosave = null
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  harness.flush.mockImplementation(async () => { if (harness.autosave?.dirty) { if (!harness.autosave.enabled) throw new Error('invalid'); await harness.autosave.save() } })
  harness.globalFlush.mockResolvedValue(undefined)
})

it('keeps an incomplete post locally and registers it as dirty but disabled until cancelled', () => {
  const view = () => PostCreate({ onCreated: vi.fn() })
  let tree = render(view)
  change(input(tree, ''), '작성 중')
  tree = render(view)
  expect(harness.autosave).toMatchObject({ dirty: true, enabled: false })
  expect(localStorage.getItem('icaros:post-create')).toContain('작성 중')
  click(button(tree, '입력 취소'))
  render(view)
  expect(harness.autosave?.dirty).toBe(false)
  expect(localStorage.getItem('icaros:post-create')).toBeNull()
})

it('creates once and saves edits made during the post request before handing off to the parent', async () => {
  const onCreated = vi.fn()
  const view = () => PostCreate({ onCreated })
  let tree = render(view)
  change(input(tree, ''), '제목')
  tree = render(view)
  const markdown = elements(tree).find(node => node.props.label === '본문 (Markdown)')!
  ;(markdown.props.onChange as (value: string) => void)('본문')
  render(view)
  const pending = deferred<Post>()
  vi.mocked(api.createPost).mockReturnValue(pending.promise)
  vi.mocked(api.save).mockResolvedValue({ ...post, title: '최신 제목', version: 'v2' })
  const first = harness.autosave!.save()
  tree = render(view)
  change(input(tree, '제목'), '최신 제목')
  render(view)
  const second = harness.autosave!.save()
  expect(api.createPost).toHaveBeenCalledTimes(1)
  pending.resolve(post)
  await Promise.all([first, second])
  expect(api.save).toHaveBeenCalledWith('posts', post.id, 'v1', expect.objectContaining({ title: '최신 제목' }))
  expect(onCreated).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: '최신 제목', version: 'v2' }))
  expect(localStorage.getItem('icaros:post-create')).toBeNull()
})

it('retries a failed post creation with its original key and payload after more edits', async () => {
  const view = () => PostCreate({ onCreated: vi.fn() })
  let tree = render(view)
  change(input(tree, ''), '제목')
  tree = render(view)
  ;(elements(tree).find(node => node.props.label === '본문 (Markdown)')!.props.onChange as (value: string) => void)('본문')
  render(view)
  vi.mocked(api.createPost).mockRejectedValueOnce(new Error('network')).mockResolvedValue(post)
  await expect(harness.autosave!.save()).rejects.toThrow('network')
  tree = render(view)
  change(input(tree, '제목'), '수정')
  render(view)
  vi.mocked(api.save).mockResolvedValue({ ...post, title: '수정', version: 'v2' })
  await harness.autosave!.save()
  expect(vi.mocked(api.createPost).mock.calls[1]).toEqual(vi.mocked(api.createPost).mock.calls[0])
})

it('freezes every vehicle field while creating and stores incomplete values locally', async () => {
  vi.mocked(resourcesApi.list).mockImplementation(async kind => kind === 'vehicle-types' ? [{ ...base, id: 'rocket' }] : [{ ...base, id: 'A', typeId: 'rocket' }])
  const onCreated = vi.fn()
  const view = () => VehicleCreate({ onCreated, onCancel: vi.fn() })
  let tree = render(view)
  await settle()
  change(input(tree, ''), 'RAON')
  tree = render(view)
  expect(harness.autosave).toMatchObject({ dirty: true, enabled: false })
  expect(localStorage.getItem('icaros:vehicle-create')).toContain('RAON')
  change(elements(tree).find(node => node.type === 'input' && node.props.placeholder === 'raon-iii')!, 'raon')
  tree = render(view)
  change(elements(tree).filter(node => node.type === 'select')[0]!, 'rocket')
  tree = render(view)
  change(elements(tree).filter(node => node.type === 'select')[1]!, 'A')
  render(view)
  expect(harness.autosave?.enabled).toBe(true)
  const pending = deferred<Rocket>()
  vi.mocked(api.createVehicle).mockReturnValue(pending.promise)
  const saving = harness.autosave!.save()
  tree = render(view)
  expect(elements(tree).filter(node => node.type === 'input' || node.type === 'select' || node.props.label === '설명 (Markdown)').every(node => node.props.disabled)).toBe(true)
  pending.resolve(vehicle)
  await saving
  expect(onCreated).toHaveBeenCalledExactlyOnceWith(vehicle)
})

it('saves gallery then model in one slot and preserves media edits made during the request', async () => {
  vi.mocked(api.list).mockResolvedValue([vehicle])
  vi.mocked(resourcesApi.vehicleMedia).mockImplementation(async (_id, kind) => ({ id: 'raon', version: 'v1', ...(kind === 'gallery' ? { mediaIds: ['one', 'two'] } : { modelMediaId: 'model', posterMediaId: 'poster' }) }))
  let tree = render(VehicleMediaEditor)
  await settle(); tree = render(VehicleMediaEditor)
  await settle(); tree = render(VehicleMediaEditor)
  click(button(tree, '제거'))
  click(button(tree, '모델 연결 해제'))
  render(VehicleMediaEditor)
  const pending = deferred<Awaited<ReturnType<typeof resourcesApi.saveVehicleMedia>>>()
  vi.mocked(resourcesApi.saveVehicleMedia).mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ id: 'raon', version: 'v2', modelMediaId: null, posterMediaId: 'poster' })
  const saving = harness.autosave!.save()
  expect(resourcesApi.saveVehicleMedia).toHaveBeenCalledTimes(1)
  tree = render(VehicleMediaEditor)
  click(button(tree, '제거'))
  render(VehicleMediaEditor)
  pending.resolve({ id: 'raon', version: 'v2', mediaIds: ['two'] })
  await saving
  tree = render(VehicleMediaEditor)
  expect(vi.mocked(resourcesApi.saveVehicleMedia).mock.calls.map(call => call[1])).toEqual(['gallery', 'model'])
  expect(harness.autosave?.dirty).toBe(true)
  expect(elements(tree).filter(node => node.props.alt?.toString().startsWith('기체 갤러리'))).toHaveLength(0)
})

it('saves vehicle order after flushing edits, by arrow and by number, and reloads the editor with new versions', async () => {
  const second: Rocket = { ...vehicle, id: 'nuri', name: 'NURI' }
  vi.mocked(api.list).mockResolvedValue([vehicle, second])
  vi.mocked(resourcesApi.vehicleMedia).mockImplementation(async (id, kind) => ({ id, version: 'v1', ...(kind === 'gallery' ? { mediaIds: [] } : { modelMediaId: null, posterMediaId: null }) }))
  render(VehicleMediaEditor)
  await settle(); render(VehicleMediaEditor)
  await settle(); let tree = render(VehicleMediaEditor)
  const order: string[] = []
  harness.flush.mockImplementation(async () => { order.push('flush') })
  harness.globalFlush.mockImplementation(async () => { order.push('global') })
  vi.mocked(api.reorderRockets).mockImplementation(async ordered => { order.push('reorder'); return ordered.map(item => ({ ...(item.id === 'raon' ? vehicle : second), version: 'v2' })) })
  expect(button(tree, '위로').props.disabled).toBe(true)
  click(button(tree, '아래로'))
  await settle(); tree = render(VehicleMediaEditor)
  expect(order).toEqual(['flush', 'global', 'reorder'])
  expect(api.reorderRockets).toHaveBeenLastCalledWith([{ id: 'nuri', version: 'v1' }, { id: 'raon', version: 'v1' }])
  expect(elements(tree).filter(node => node.props.className === 'listItem').map(node => node.key)).toEqual(['nuri', 'raon'])
  await settle(); tree = render(VehicleMediaEditor)
  expect(elements(tree).find(node => node.props['aria-label'] === '선택한 기체의 순서')?.props.value).toBe('2')
  change(elements(tree).find(node => node.props['aria-label'] === '선택한 기체의 순서')!, '1')
  tree = render(VehicleMediaEditor)
  click(button(tree, '이 순서로 이동'))
  await settle(); tree = render(VehicleMediaEditor)
  expect(api.reorderRockets).toHaveBeenLastCalledWith([{ id: 'raon', version: 'v2' }, { id: 'nuri', version: 'v2' }])
  vi.mocked(api.reorderRockets).mockRejectedValueOnce(new Error('다른 변경 사항과 충돌했습니다.'))
  click(button(tree, '아래로'))
  await settle(); tree = render(VehicleMediaEditor)
  expect(elements(tree).some(node => node.props.role === 'alert' && node.props.children === '다른 변경 사항과 충돌했습니다.')).toBe(true)
})

it('keeps media save failures visible to the hook and does not start the model slot after gallery failure', async () => {
  vi.mocked(api.list).mockResolvedValue([vehicle])
  vi.mocked(resourcesApi.vehicleMedia).mockImplementation(async (_id, kind) => ({ id: 'raon', version: 'v1', ...(kind === 'gallery' ? { mediaIds: ['one'] } : { modelMediaId: 'model', posterMediaId: null }) }))
  render(VehicleMediaEditor)
  await settle(); render(VehicleMediaEditor)
  await settle(); const tree = render(VehicleMediaEditor)
  click(button(tree, '제거')); click(button(tree, '모델 연결 해제'))
  render(VehicleMediaEditor)
  vi.mocked(resourcesApi.saveVehicleMedia).mockRejectedValue(new Error('media conflict'))
  await expect(harness.autosave!.save()).rejects.toThrow('media conflict')
  expect(resourcesApi.saveVehicleMedia).toHaveBeenCalledTimes(1)
  render(VehicleMediaEditor)
  expect(harness.autosave?.dirty).toBe(true)
})

it('cancels an incomplete vehicle before notifying the parent, with no creation request', async () => {
  vi.mocked(resourcesApi.list).mockResolvedValue([])
  const onCancel = vi.fn()
  const view = () => VehicleCreate({ onCreated: vi.fn(), onCancel })
  let tree = render(view)
  await settle()
  change(input(tree, ''), '미완성')
  tree = render(view)
  expect(harness.autosave).toMatchObject({ dirty: true, enabled: false })
  click(button(tree, '취소'))
  expect(onCancel).not.toHaveBeenCalled()
  render(view)
  expect(harness.autosave?.dirty).toBe(false)
  expect(onCancel).toHaveBeenCalledOnce()
  expect(api.createVehicle).not.toHaveBeenCalled()
  expect(localStorage.getItem('icaros:vehicle-create')).toBeNull()
})

it('writes the local post draft once per edit while retaining recovery data', () => {
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem, removeItem: vi.fn() })
  const view = () => PostCreate({ onCreated: vi.fn() })
  const tree = render(view)
  change(input(tree, ''), '보관할 제목')
  render(view)
  expect(setItem).toHaveBeenCalledTimes(1)
  expect(JSON.parse(setItem.mock.calls[0]![1])).toMatchObject({ draft: { title: '보관할 제목' } })
})

function sessionStore() {
  const map = new Map<string, string>()
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value) }, removeItem: (key: string) => { map.delete(key) } }
}
const setting: SiteContent = { ...base, id: 'donation.current', value: '0' }
const expired = Object.assign(new Error('expired'), { status: 401 })

it('stashes the dirty draft and signals expiry once when saving gets 401', async () => {
  vi.stubGlobal('window', { sessionStorage: sessionStore() })
  const expiry = vi.fn(); const off = onSessionExpired(expiry)
  const { default: RealEditor } = await vi.importActual<typeof import('./Editor')>('./Editor')
  const view = () => RealEditor({ kind: 'site', record: setting, onSaved: vi.fn() })
  const tree = render(view)
  ;(elements(tree).find(node => node.type === 'textarea')!.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: '12' } })
  render(view)
  vi.mocked(api.save).mockRejectedValue(expired)
  await expect(harness.autosave!.save()).rejects.toThrow('expired')
  expect(JSON.parse(window.sessionStorage.getItem('icaros:cms:recovery:site:donation.current')!)).toEqual({ baseVersion: 'v1', draft: { value: '12' } })
  expect(expiry).toHaveBeenCalledTimes(1)
  off()
})

it('keeps one recovery draft per editor and redirects once when several editors expire together', async () => {
  vi.stubGlobal('window', { sessionStorage: sessionStore() })
  const expiry = vi.fn(); const off = onSessionExpired(expiry)
  const { default: RealEditor } = await vi.importActual<typeof import('./Editor')>('./Editor')
  vi.mocked(api.save).mockRejectedValue(expired)
  for (const record of [setting, { ...setting, id: 'donation.goal' }]) {
    harness.cells = []; harness.cursor = 0; harness.effects = []
    const view = () => RealEditor({ kind: 'site', record, onSaved: vi.fn() })
    const tree = render(view)
    ;(elements(tree).find(node => node.type === 'textarea')!.props.onChange as (event: { target: { value: string } }) => void)({ target: { value: `edited ${record.id}` } })
    render(view)
    await expect(harness.autosave!.save()).rejects.toThrow('expired')
  }
  expect(window.sessionStorage.getItem('icaros:cms:recovery:site:donation.current')).not.toBeNull()
  expect(window.sessionStorage.getItem('icaros:cms:recovery:site:donation.goal')).not.toBeNull()
  expect(expiry).toHaveBeenCalledTimes(1)
  off()
})

it('restores the stashed draft on remount with a notice', async () => {
  const store = sessionStore()
  store.setItem('icaros:cms:recovery:site:donation.current', JSON.stringify({ baseVersion: 'v1', draft: { value: 'kept' } }))
  vi.stubGlobal('window', { sessionStorage: store })
  const { default: RealEditor } = await vi.importActual<typeof import('./Editor')>('./Editor')
  const view = () => RealEditor({ kind: 'site', record: setting, onSaved: vi.fn() })
  render(view); await settle()
  const tree = render(view)
  expect(elements(tree).find(node => node.type === 'textarea')!.props.value).toBe('kept')
  expect(elements(tree).some(node => node.props.children === '세션 만료 전 편집 내용을 복원했습니다.')).toBe(true)
  expect(store.getItem('icaros:cms:recovery:site:donation.current')).toBeNull()
})

it('enters the conflict flow when the restored draft is based on an older version', async () => {
  const store = sessionStore()
  store.setItem('icaros:cms:recovery:site:donation.current', JSON.stringify({ baseVersion: 'v0', draft: { value: 'old base' } }))
  vi.stubGlobal('window', { sessionStorage: store })
  const { default: RealEditor } = await vi.importActual<typeof import('./Editor')>('./Editor')
  const view = () => RealEditor({ kind: 'site', record: setting, onSaved: vi.fn() })
  render(view); await settle()
  const tree = render(view)
  expect(elements(tree).some(node => node.type === 'button' && node.props.children === '내 수정본 유지하며 최신본 확인')).toBe(true)
  expect(harness.autosave?.enabled).toBe(false)
})

it('creates the empty thanks list setting on request and then edits it with the shared site editor', async () => {
  const thanks = { ...base, id: 'donate.thanks', value: '' }
  vi.mocked(api.list).mockResolvedValue([{ ...base, id: 'nav.about', value: '소개' }])
  vi.mocked(api.createSiteSetting).mockResolvedValue(thanks)
  render(DonationThanksEditor)
  await settle(); let tree = render(DonationThanksEditor)
  expect(api.list).toHaveBeenCalledWith('site')
  expect(elements(tree).some(node => node.type === Editor)).toBe(false)
  click(button(tree, '감사 명단 만들기'))
  await settle(); tree = render(DonationThanksEditor)
  expect(api.createSiteSetting).toHaveBeenCalledExactlyOnceWith('donate.thanks', '')
  expect(elements(tree).find(node => node.type === Editor)?.props).toMatchObject({ kind: 'site', record: thanks })
})

it('opens an existing thanks list without creating it again', async () => {
  const thanks = { ...base, id: 'donate.thanks', value: '김후원\n(주)예시' }
  vi.mocked(api.list).mockResolvedValue([thanks])
  render(DonationThanksEditor)
  await settle(); const tree = render(DonationThanksEditor)
  expect(elements(tree).find(node => node.type === Editor)?.props).toMatchObject({ kind: 'site', record: thanks })
  expect(api.createSiteSetting).not.toHaveBeenCalled()
})
