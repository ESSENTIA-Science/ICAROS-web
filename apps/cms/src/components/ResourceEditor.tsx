import { useCallback, useEffect, useRef, useState } from 'react'
import { resourcesApi } from '../lib/api/resources'
import { useAutosave } from '../lib/useAutosave'
import { noteCmsChange, trackCmsOperation } from '../lib/cmsChanges'
import { fields, resourceLabels, type ResourceKind, type ResourceRecord } from '../lib/resources'
import MarkdownField from './MarkdownField'
import ImagePreview from './ImagePreview'
import { preserveOnSessionExpiry, restoredMessage, takeExpiredDraft } from '../lib/sessionRecovery'

const supportedWrites = new Set<ResourceKind>(['departments', 'members', 'vehicle-types', 'vehicle-series', 'panels', 'donation-rounds'])
const mediaKinds = ['image', 'video', 'pdf', 'model'] as const
function initial(kind: ResourceKind): Partial<ResourceRecord> {
  return kind === 'panels' ? { mediaKind: 'image', position: 0, ctaLabel: null, ctaHref: null, published: false } : kind === 'vehicles' ? { galleryMediaIds: [], modelMediaId: null, published: false, position: 0 } : kind === 'post-attachments' ? { mediaKind: 'pdf', position: 0 } : kind === 'members' ? { departmentIds: [], published: false } : kind === 'departments' ? { leadMemberId: null } : {}
}
function payload(kind: ResourceKind, draft: Partial<ResourceRecord>) {
  return Object.fromEntries((fields[kind] ?? []).filter(key => draft[key] !== undefined).map(key => [key, (kind === 'panels' && (key === 'ctaLabel' || key === 'ctaHref')) || (kind === 'members' && (key === 'school' || key === 'positionTitle')) ? draft[key]?.trim() || null : draft[key]]))
}
function validation(kind: ResourceKind, draft: Partial<ResourceRecord>) {
  if (draft.position !== undefined && (!Number.isInteger(draft.position) || draft.position < 0 || draft.position > 9999)) return '표시 순서는 0~9999 사이의 정수로 입력하세요.'
  if ((draft.name?.length ?? 0) > 120 || (draft.description?.length ?? 0) > 20000) return '이름은 120자, 설명은 20,000자 이내로 입력하세요.'
  if (kind === 'members' && ((draft.positionTitle?.trim().length ?? 0) > 60 || (draft.school?.trim().length ?? 0) > 200)) return '직책은 60자, 학교는 200자 이내로 입력하세요.'
  if (kind === 'panels') {
    if ((draft.title?.length ?? 0) > 500 || (draft.ctaLabel?.length ?? 0) > 200) return '제목은 500자, 버튼 문구는 200자 이내로 입력하세요.'
    if (draft.ctaHref?.trim() && !(/^#[a-z][a-z0-9_-]{0,63}$/.test(draft.ctaHref.trim()) || /^\/(?:vehicles|missions|posts|member)(?:\/[a-zA-Z0-9_-]+){0,3}\/?$/.test(draft.ctaHref.trim()))) return '이동 버튼 링크에 지원하는 사이트 내부 경로를 입력하세요.'
    if (!draft.title?.trim() || !draft.mediaId) return '제목과 미디어를 입력하세요.'
    if (Boolean(draft.ctaLabel?.trim()) !== Boolean(draft.ctaHref?.trim())) return '버튼 문구와 이동할 페이지 링크를 함께 입력하세요.'
  } else if (kind === 'donation-rounds') {
    if (!draft.roundLabel?.trim() || !Number.isSafeInteger(draft.goal) || !Number.isSafeInteger(draft.amount) || (draft.goal ?? 0) < 0 || (draft.amount ?? 0) < 0) return '후원 차수와 0 이상의 정수 금액을 입력하세요.'
  } else if (!draft.name?.trim()) return '이름을 입력하세요.'
  if ((kind === 'vehicle-series' || kind === 'vehicles') && !draft.typeId) return '기체 분류를 선택하세요.'
  return ''
}
function title(record: ResourceRecord) { return record.name || record.title || record.roundLabel || record.id }
export default function ResourceEditor({ kind, onChanged, optionsRevision = 0 }: {
  kind: ResourceKind; onChanged?: () => void; optionsRevision?: number
}) {
  const readOnly = import.meta.env.VITE_ICAROS_DEMO === '1' || !supportedWrites.has(kind)
  const [items, setItems] = useState<ResourceRecord[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Partial<ResourceRecord>>(initial(kind))
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [departments, setDepartments] = useState<ResourceRecord[]>([])
  const [types, setTypes] = useState<ResourceRecord[]>([])
  const [series, setSeries] = useState<ResourceRecord[]>([])
  const [members, setMembers] = useState<ResourceRecord[]>([])
  const active = items.find(item => item.id === selected)
  const [conflict, setConflict] = useState(false)
  const [latestChecked, setLatestChecked] = useState(false)
  const [sessionKey, setSessionKey] = useState(() => selected ?? crypto.randomUUID())
  const session = useRef<{ id: string | null; attempt: { id: string; draft: Partial<ResourceRecord> } | null }>({ id: selected, attempt: null })
  const records = useRef(items)
  useEffect(() => { records.current = items }, [items])
  const readId = useRef(0)
  const load = useCallback(async (preserveDraft = false) => {
    const currentRead = ++readId.current
    setLoading(true); setError('')
    try {
      const loaded = await resourcesApi.list(kind)
      if (currentRead !== readId.current) return
      records.current = loaded; setItems(loaded)
      if (!preserveDraft) {
        const next = kind === 'donation-rounds' ? loaded[0] : loaded.find(item => item.id === session.current.id)
        if (!next) session.current.attempt = null
        session.current.id = next?.id ?? null
        setSelected(next?.id ?? null); setDraft(next ? { ...next } : initial(kind))
        const restored = takeExpiredDraft<Partial<ResourceRecord>>(`${kind}:${next?.id ?? 'new'}`)
        if (restored) {
          setDraft(restored.draft); setMessage(restoredMessage)
          if (next && restored.baseVersion !== next.version) { setConflict(true); setLatestChecked(false) }
        }
      } else setLatestChecked(true)
      if (kind === 'departments') { const related = await resourcesApi.list('members'); if (currentRead === readId.current) setMembers(related) }
      if (kind === 'members') { const related = await resourcesApi.list('departments'); if (currentRead === readId.current) setDepartments(related) }
      if (kind === 'vehicle-series') { const related = await resourcesApi.list('vehicle-types'); if (currentRead === readId.current) setTypes(related) }
      if (kind === 'vehicles') {
        const [t, s] = await Promise.all([resourcesApi.list('vehicle-types'), resourcesApi.list('vehicle-series')])
        if (currentRead === readId.current) { setTypes(t); setSeries(s) }
      }
    } catch (cause) { if (currentRead === readId.current) setError(cause instanceof Error ? cause.message : '목록을 불러오지 못했습니다.') }
    finally { if (currentRead === readId.current) setLoading(false) }
  }, [kind])
  useEffect(() => { queueMicrotask(() => void load()) }, [load])
  useEffect(() => {
    if (kind !== 'vehicle-series' || optionsRevision === 0) return
    let cancelled = false
    resourcesApi.list('vehicle-types').then(records => { if (!cancelled) setTypes(records) })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : '기체 분류를 불러오지 못했습니다.') })
    return () => { cancelled = true }
  }, [kind, optionsRevision])
  function select(record: ResourceRecord | null) {
    setSessionKey(record?.id ?? crypto.randomUUID())
    session.current = { id: record?.id ?? null, attempt: null }
    setSelected(record?.id ?? null); setDraft(record ? { ...record } : initial(kind)); setError(''); setMessage('')
  }
  const invalid = validation(kind, draft)
  const dirty = JSON.stringify(payload(kind, draft)) !== JSON.stringify(payload(kind, active ?? initial(kind)))
  async function save() {
    if (readOnly) return
    if (invalid) { setError(invalid); throw new Error(invalid) }
    setError(''); setMessage('')
    const sent = JSON.stringify(draft)
    const current = records.current.find(item => item.id === session.current.id)
    try {
      if (!current && !session.current.attempt) session.current.attempt = { id: resourcesApi.newId(kind), draft: payload(kind, draft) }
      let result = current ? await resourcesApi.update(kind, current.id, current.version, payload(kind, draft)) : await resourcesApi.create(kind, session.current.attempt!.draft, session.current.attempt!.id)
      if (!current) {
        session.current.id = result.id
        records.current = [...records.current, result]
        setItems(records.current); setSelected(result.id)
      }
      if (!current && JSON.stringify(payload(kind, draft)) !== JSON.stringify(session.current.attempt!.draft))
        result = await resourcesApi.update(kind, result.id, result.version, payload(kind, draft))
      records.current = records.current.map(item => item.id === result.id ? result : item)
      session.current.id = result.id
      setItems(records.current)
      setSelected(result.id)
      setDraft(previous => JSON.stringify(previous) === sent ? { ...result } : previous)
      onChanged?.()
    } catch (cause) {
      preserveOnSessionExpiry(cause, `${kind}:${current?.id ?? 'new'}`, current?.version ?? '', draft)
      if (typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 409) { setConflict(true); setLatestChecked(false) }
      setError(cause instanceof Error ? cause.message : '저장에 실패했습니다.'); throw cause
    }
  }
  const autosave = useAutosave({ key: `${kind}:${sessionKey}`, dirty, fingerprint: JSON.stringify(payload(kind, draft)), enabled: !readOnly && !invalid && !busy && !loading && !conflict && (kind !== 'donation-rounds' || Boolean(active)), save })
  async function changeSelection(id: string | null) {
    if (loading || busy) return
    try {
      if (dirty && invalid && !readOnly) throw new Error(invalid)
      await autosave.flush()
      select(records.current.find(item => item.id === id) ?? null)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '저장을 완료한 후 항목을 전환하세요.') }
  }
  function resolveConflict(reapply: boolean) {
    autosave.reset()
    if (!reapply) select(records.current.find(item => item.id === session.current.id) ?? null)
    else if (!records.current.some(item => item.id === session.current.id)) {
      setSessionKey(crypto.randomUUID()); session.current = { id: null, attempt: null }; setSelected(null)
    }
    setConflict(false); setLatestChecked(false); setError('')
  }
  async function refresh() {
    if (loading || busy) return
    if (conflict) { await load(true); return }
    try {
      if (dirty && invalid && !readOnly) throw new Error(invalid)
      await autosave.flush()
      await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : '저장을 완료한 후 새로고침하세요.') }
  }
  async function create() {
    if (loading || busy) return
    if (invalid) { setError(invalid); return }
    try { await autosave.flush() } catch (cause) { setError(cause instanceof Error ? cause.message : '생성에 실패했습니다.') }
  }
  function set(key: keyof ResourceRecord, value: unknown) { setDraft(previous => ({ ...previous, [key]: value })) }
  async function remove() {
    if (loading || busy || !active || readOnly || !window.confirm(`${title(active)} 항목을 삭제할까요?`)) return
    setError(''); setMessage('')
    try {
      await autosave.flush()
      setBusy(true)
      const current = records.current.find(item => item.id === active.id)
      if (!current) return
      await resourcesApi.remove(kind, current.id, current.version)
      noteCmsChange()
      records.current = records.current.filter(item => item.id !== current.id)
      setItems(records.current); select(null); setMessage('서버에서 삭제되었습니다.'); onChanged?.() }
    catch (cause) { setError(cause instanceof Error ? cause.message : '삭제에 실패했습니다.') }
    finally { setBusy(false) }
  }
  async function upload(file: File, key: 'mediaId' | 'imageMediaId' | 'posterMediaId' | 'modelMediaId' | 'galleryMediaIds') {
    if (readOnly || loading || busy) return
    const allowed = key === 'imageMediaId' || key === 'posterMediaId' ? ['image/jpeg', 'image/png', 'image/webp'] : key === 'modelMediaId' ? ['model/gltf-binary'] : kind === 'post-attachments' ? ['application/pdf', 'video/mp4'] : ['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
    if (!allowed.includes(file.type)) { setError('지원하지 않는 파일 형식입니다.'); return }
    setBusy(true); setError(''); setMessage('')
    // 게시 요청은 파일 전송뿐 아니라 새 미디어 ID의 폼 연결까지 기다려야 한다.
    try {
      await trackCmsOperation(async () => {
        try {
          const media = await resourcesApi.upload(file, key === 'imageMediaId' ? 'member' : undefined)
          if (key === 'galleryMediaIds') set(key, [...(draft.galleryMediaIds ?? []), media.id])
          else set(key, media.id)
          if (key === 'mediaId') set('mediaKind', file.type === 'application/pdf' ? 'pdf' : file.type.startsWith('video/') ? 'video' : 'image')
          setMessage('파일 업로드가 확인되었습니다. 필수 값이 입력되면 자동으로 연결됩니다.')
        } finally { setBusy(false) }
      })
    } catch (cause) { setError(cause instanceof Error ? cause.message : '업로드에 실패했습니다.') }
  }
  async function move(offset: number) {
    if (!active || readOnly || loading || busy) return
    setError('')
    try {
      if (dirty && invalid) throw new Error(invalid)
      await autosave.flush()
      const current = records.current.find(item => item.id === active.id)
      if (!current) return
      const sorted = [...records.current].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      const index = sorted.findIndex(item => item.id === current.id)
      const other = sorted[index + offset]
      if (!other) return
      setBusy(true)
      if (kind !== 'departments' && kind !== 'panels') return
      sorted.splice(index, 1); sorted.splice(index + offset, 0, current)
      const next = await resourcesApi.reorder(kind, sorted.map(item => ({ id: item.id, version: item.version })))
      records.current = next; setItems(next)
      setDraft({ ...next.find(item => item.id === current.id)! })
      noteCmsChange()
      setMessage('순서가 서버에 저장되었습니다.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : '순서 변경에 실패했습니다. 새로고침해 상태를 확인하세요.') }
    finally { setBusy(false) }
  }
  const membersInDepartment = kind === 'departments' && active ? members.filter(member => member.departmentIds?.includes(active.id)) : []
  return <div className="workspace"><aside className="card list"><h2>목록 <span className="count">{items.length}</span></h2>{kind !== 'donation-rounds' && <button type="button" disabled={readOnly || busy || loading} onClick={() => void changeSelection(null)}>새 항목</button>}<button type="button" disabled={busy || loading} onClick={() => void refresh()}>새로고침</button>{loading ? <p>불러오는 중…</p> : <div className="listItems">{items.map(item => <button className="listItem" disabled={busy || loading} aria-current={selected === item.id ? 'true' : undefined} key={item.id} onClick={() => void changeSelection(item.id)}>{title(item)}</button>)}</div>}</aside><section className="card editor"><div className="cardHead"><h3>{active ? readOnly ? '상세 보기' : '항목 편집' : readOnly ? '읽기 전용' : '새 항목'}</h3>{active && <span className="mono">{active.id}</span>}</div>
    {readOnly && <p className="notice" role="status">{import.meta.env.VITE_ICAROS_DEMO === '1' ? '로컬 DB 미리보기는 읽기 전용입니다.' : '이 콘텐츠 종류는 저장 API가 아직 연결되지 않았습니다.'}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}{message && <p className="notice" role="status">{message}</p>}
    {!readOnly && <p className="hint">변경 사항은 자동 저장되고, 몇 초 안에 사이트에 자동 반영됩니다.</p>}
    {!readOnly && <p className="hint" role="status">{invalid && dirty ? invalid : { idle: '자동 저장 대기', pending: '저장 대기 중…', saving: '저장 중…', saved: '자동 저장됨', error: '자동 저장 실패' }[autosave.status]}</p>}
    {autosave.error && <p className="notice error" role="alert">{autosave.error}</p>}
    {conflict && <div className="notice" role="status"><p>다른 관리자의 변경과 충돌했습니다. 내 입력은 보존되어 있으며 자동 저장을 중지했습니다.</p><button type="button" disabled={busy || loading} onClick={() => void refresh()}>내 수정본 유지하며 최신본 확인</button>{latestChecked && <><pre>{active ? JSON.stringify(active, null, 2) : '서버에서 삭제된 항목입니다.'}</pre><button type="button" disabled={busy || loading} onClick={() => resolveConflict(true)}>내 수정본 재적용</button><button type="button" disabled={busy || loading} onClick={() => resolveConflict(false)}>수정본 폐기</button></>}</div>}
    {membersInDepartment.length > 0 && <p className="notice">배정 인원 {membersInDepartment.length}명: {membersInDepartment.map(title).join(', ')}. 삭제하려면 먼저 멤버를 다른 부서 또는 미배정으로 변경하세요.</p>}
    <div className="fields">{(fields[kind] ?? []).map(key => {
      if (key === 'posterMediaId') return <div key={key}><label>영상 대체 이미지<input type="file" aria-label="영상 대체 이미지 업로드" accept="image/jpeg,image/png,image/webp" disabled={readOnly || busy || loading} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file, key); event.target.value = '' }} /></label><small className="hint">영상 재생 전, 모션 감소 설정 또는 영상 오류 시 표시할 이미지를 선택하세요.</small><ImagePreview key={draft.posterMediaId ?? 'none'} mediaId={draft.posterMediaId} alt="영상 대체 이미지 미리보기" /><button type="button" disabled={readOnly || busy || loading || !draft.posterMediaId} onClick={() => set(key, null)}>영상 대체 이미지 제거</button></div>
      if (key === 'imageMediaId') return <div key={key}><label>프로필 사진<input type="file" aria-label="프로필 사진 업로드" accept="image/jpeg,image/png,image/webp" disabled={readOnly || busy || loading} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file, key); event.target.value = '' }} /></label><ImagePreview key={draft.imageMediaId ?? 'none'} mediaId={draft.imageMediaId} alt="프로필 사진 미리보기" /><button type="button" disabled={readOnly || busy || loading || !draft.imageMediaId} onClick={() => set(key, null)}>프로필 사진 제거</button></div>
      if (key === 'galleryMediaIds') return <div key={key}><strong>갤러리</strong><div className="mediaList">{(draft.galleryMediaIds ?? []).map((id, index) => <div key={`${id}-${index}`}><ImagePreview mediaId={id} alt={`갤러리 이미지 ${index + 1}`} /><span>{id}</span><button disabled={readOnly || busy || loading} onClick={() => set(key, (draft.galleryMediaIds ?? []).filter((_, i) => i !== index))}>제거</button><button disabled={readOnly || busy || loading || index === 0} onClick={() => { const list = [...(draft.galleryMediaIds ?? [])]; [list[index - 1], list[index]] = [list[index]!, list[index - 1]!]; set(key, list) }}>↑</button></div>)}</div><input aria-label="갤러리 이미지 추가" type="file" accept="image/jpeg,image/png,image/webp" disabled={readOnly || busy || loading} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file, key); event.target.value = '' }} /></div>
      if (key === 'mediaId' || key === 'modelMediaId') return <div key={key}><label>{key === 'modelMediaId' ? '선택적 GLB 모델' : '미디어'}<input value={String(draft[key] ?? '')} readOnly /><input type="file" aria-label={key === 'modelMediaId' ? 'GLB 업로드' : '미디어 업로드'} accept={key === 'modelMediaId' ? '.glb,model/gltf-binary' : kind === 'post-attachments' ? '.pdf,video/mp4' : 'image/jpeg,image/png,image/webp,video/mp4'} disabled={readOnly || busy || loading} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file, key); event.target.value = '' }} /></label>{key === 'mediaId' && draft.mediaKind === 'image' && <ImagePreview key={draft.mediaId ?? 'none'} mediaId={draft.mediaId} alt="미디어 이미지 미리보기" />}<button type="button" disabled={readOnly || busy || loading || !draft[key]} onClick={() => set(key, null)}>연결 해제</button></div>
      if (key === 'leadMemberId') return <label key={key}>맨 위에 표시할 멤버<select disabled={readOnly || busy || loading} value={draft.leadMemberId ?? ''} onChange={event => set(key, event.target.value || null)}><option value="">미지정 (기존 순서)</option>{membersInDepartment.map(member => <option key={member.id} value={member.id}>{title(member)}</option>)}</select></label>
      if (key === 'departmentIds') return <fieldset key={key} className="departmentChoices" disabled={readOnly || busy || loading}><legend>소속 부서</legend>{departments.length ? departments.map(option => <label key={option.id}><input type="checkbox" checked={(draft.departmentIds ?? []).includes(option.id)} onChange={event => set(key, event.target.checked ? [...(draft.departmentIds ?? []), option.id] : (draft.departmentIds ?? []).filter(id => id !== option.id))} />{title(option)}</label>) : <span className="hint">등록된 부서가 없습니다.</span>}</fieldset>
      if (key === 'departmentId' || key === 'typeId' || key === 'seriesId') { const options = key === 'departmentId' ? departments : key === 'typeId' ? types : series; return <label key={key}>{key === 'departmentId' ? '부서' : key === 'typeId' ? '분류' : '시리즈'}<select disabled={readOnly || busy || loading} value={String(draft[key] ?? '')} onChange={event => set(key, event.target.value || null)}><option value="">미배정</option>{options.map(option => <option key={option.id} value={option.id}>{title(option)}</option>)}</select></label> }
      if (key === 'mediaKind') return <label key={key}>미디어 종류<select disabled={readOnly || busy || loading} value={draft.mediaKind ?? 'image'} onChange={event => set(key, event.target.value)}>{mediaKinds.filter(value => kind !== 'post-attachments' ? value === 'image' || value === 'video' : value === 'pdf' || value === 'video').map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      if (key === 'published') return <label key={key}>{resourceLabels[key]}<input type="checkbox" disabled={readOnly || busy || loading} checked={draft.published ?? false} onChange={event => set(key, event.target.checked)} /></label>
      if (key === 'school' || key === 'positionTitle') return <label key={key}>{resourceLabels[key]}<input type="text" maxLength={key === 'school' ? 200 : 60} placeholder={key === 'school' ? '예: 제주과학고등학교' : '예: 총괄, 부총괄, 부장 (없으면 비워 두세요)'} disabled={readOnly || busy || loading} value={draft[key] ?? ''} onChange={event => set(key, event.target.value)} /></label>
      if (key === 'ctaHref') return <label key={key}>{resourceLabels[key]}<input type="text" list="panel-cta-pages" placeholder="/vehicles" disabled={readOnly || busy || loading} value={draft.ctaHref ?? ''} onChange={event => set(key, event.target.value)} /><small className="hint">사이트 내부 경로를 입력하세요. 예: /vehicles, /missions, /posts</small><datalist id="panel-cta-pages"><option value="/vehicles" /><option value="/missions" /><option value="/posts" /><option value="/member" /><option value="#support" /><option value="#contact" /></datalist></label>
      if (key === 'description') return <MarkdownField uploadIntent={kind === 'members' ? 'member' : undefined} key={key} label={resourceLabels[key] ?? key} disabled={readOnly || busy || loading} value={String(draft[key] ?? '')} onChange={value => set(key, value)} />
      const numeric = key === 'amount' || key === 'goal' || key === 'position'
      return <label key={key}>{resourceLabels[key] ?? key}<input disabled={readOnly || busy || loading} type={numeric ? 'number' : 'text'} min={numeric ? 0 : undefined} value={String(draft[key] ?? '')} onChange={event => set(key, numeric ? Number(event.target.value) : event.target.value)} /></label>
    })}</div>
    {(kind === 'panels' || kind === 'departments') && active && <div className="actions"><button disabled={readOnly || busy || loading} onClick={() => void move(-1)}>위로</button><button disabled={readOnly || busy || loading} onClick={() => void move(1)}>아래로</button></div>}
    {kind === 'post-attachments' && draft.mediaId && <p className="hint">PDF·영상은 공개 페이지에서 명시적 클릭 후 열립니다. 이 화면은 첨부 ID만 표시합니다.</p>}
    <div className="actions">{!active && kind !== 'donation-rounds' && <button className="primary" disabled={readOnly || busy || loading} onClick={() => void create()}>항목 생성</button>}{active && kind !== 'donation-rounds' && <button disabled={readOnly || busy || loading || membersInDepartment.length > 0} onClick={() => void remove()}>삭제</button>}</div>
  </section></div>
}
