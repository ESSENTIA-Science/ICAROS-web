import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api/client'
import type { ContentMap } from '../lib/api/types'
import { THANKS_SETTING_ID } from '../lib/thanks'
import Editor from './Editor'

type Setting = ContentMap['site']

/** Edits the public "Thanks to" list. It is one site setting, so saving and publishing work like every other setting. */
export default function DonationThanksEditor() {
  const demo = import.meta.env.VITE_ICAROS_DEMO === '1'
  const [record, setRecord] = useState<Setting | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const readId = useRef(0)
  const load = useCallback(async () => {
    const current = ++readId.current
    setLoading(true); setError('')
    try {
      const settings = await api.list('site')
      if (current === readId.current) setRecord(settings.find(item => item.id === THANKS_SETTING_ID) ?? null)
    } catch (cause) {
      if (current === readId.current) setError(cause instanceof Error ? cause.message : '명단을 불러오지 못했습니다.')
    } finally { if (current === readId.current) setLoading(false) }
  }, [])
  useEffect(() => { queueMicrotask(() => void load()) }, [load])
  async function create() {
    if (demo || busy) return
    setBusy(true); setError('')
    try { setRecord(await api.createSiteSetting(THANKS_SETTING_ID, '')) }
    catch (cause) { setError(cause instanceof Error ? cause.message : '명단을 만들지 못했습니다.') }
    finally { setBusy(false) }
  }
  if (loading) return <div className="card">불러오는 중…</div>
  if (record) return <Editor key={record.id} kind="site" record={record} onSaved={setRecord} />
  return <section className="card editor"><h3>Thanks to 명단</h3>
    <p className="hint">후원 섹션 아래에 감사 인사와 함께 보일 후원자 명단입니다. 아직 만들어지지 않았습니다.</p>
    {error && <p className="notice error" role="alert">{error}</p>}
    {demo && <p className="notice">로컬 DB 미리보기는 읽기 전용입니다.</p>}
    <div className="actions"><button className="primary" type="button" disabled={demo || busy} onClick={() => void create()}>감사 명단 만들기</button><button type="button" disabled={busy} onClick={() => void load()}>새로고침</button></div>
  </section>
}
