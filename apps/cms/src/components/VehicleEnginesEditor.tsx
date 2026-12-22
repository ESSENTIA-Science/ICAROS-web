import type { VehicleEngine } from '../lib/api/types'
import { BLANK_ENGINE, MAX_VEHICLE_ENGINES, engineProblems } from '../lib/vehicleEngines'

/** Empty optional inputs are stored as null so the public table shows a dash, not an empty cell. */
const optional = (value: string) => value.trim() === '' ? null : value.trim()

export default function VehicleEnginesEditor({ engines, onChange, disabled = false }: {
  engines: VehicleEngine[]; onChange: (engines: VehicleEngine[]) => void; disabled?: boolean
}) {
  function change(index: number, patch: Partial<VehicleEngine>) {
    onChange(engines.map((item, at) => at === index ? { ...item, ...patch } : item))
  }
  function move(index: number, to: number) {
    const next = [...engines]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item!)
    onChange(next)
  }
  return <section className="vehicleEnginesEditor" aria-label="로켓 모터">
    <div className="cardHead"><h3>로켓 모터</h3><span>{engines.length}/{MAX_VEHICLE_ENGINES}</span></div>
    <p className="hint">공개 기체 페이지의 추력 표(Propulsion)에 이 순서대로 나옵니다. 추력·연소 시간·연소 방식은 비워 둘 수 있고, 비운 값은 표에 —로 표시됩니다.</p>
    {engines.length === 0 && <p className="hint">등록된 모터가 없습니다. 공개 페이지에는 “등록된 엔진 정보가 없습니다.”가 표시됩니다.</p>}
    {engines.map((item, index) => {
      const n = index + 1
      const problems = engineProblems(item)
      return <fieldset className="vehicleEngineFields" key={index} disabled={disabled}>
        <legend>모터 {n}</legend>
        <label>모터 종류<input aria-label={`모터 ${n} 종류`} maxLength={120} placeholder="예: KNSB I-class" value={item.type} aria-invalid={!!problems.type} onChange={event => change(index, { type: event.target.value })} />{problems.type && <small className="fieldError">{problems.type}</small>}</label>
        <label>추력 (Ns)<input aria-label={`모터 ${n} 추력`} inputMode="decimal" maxLength={11} value={item.thrustN ?? ''} aria-invalid={!!problems.thrustN} onChange={event => change(index, { thrustN: optional(event.target.value) })} />{problems.thrustN && <small className="fieldError">{problems.thrustN}</small>}</label>
        <label>연소 시간 (s)<input aria-label={`모터 ${n} 연소 시간`} inputMode="decimal" maxLength={11} value={item.burnTimeS ?? ''} aria-invalid={!!problems.burnTimeS} onChange={event => change(index, { burnTimeS: optional(event.target.value) })} />{problems.burnTimeS && <small className="fieldError">{problems.burnTimeS}</small>}</label>
        <label>개수<input aria-label={`모터 ${n} 개수`} type="number" min={1} max={99} step={1} value={Number.isFinite(item.count) ? item.count : ''} aria-invalid={!!problems.count} onChange={event => change(index, { count: event.target.value === '' ? Number.NaN : Number(event.target.value) })} />{problems.count && <small className="fieldError">{problems.count}</small>}</label>
        <label>연소 방식<input aria-label={`모터 ${n} 연소 방식`} maxLength={60} placeholder="예: 단발" value={item.mode ?? ''} aria-invalid={!!problems.mode} onChange={event => change(index, { mode: event.target.value === '' ? null : event.target.value })} />{problems.mode && <small className="fieldError">{problems.mode}</small>}</label>
        <div className="vehicleEngineActions">
          <button type="button" aria-label={`모터 ${n} 위로`} disabled={index === 0} onClick={() => move(index, index - 1)}>위로</button>
          <button type="button" aria-label={`모터 ${n} 아래로`} disabled={index === engines.length - 1} onClick={() => move(index, index + 1)}>아래로</button>
          <button type="button" aria-label={`모터 ${n} 삭제`} onClick={() => onChange(engines.filter((_, at) => at !== index))}>삭제</button>
        </div>
      </fieldset>
    })}
    <button type="button" disabled={disabled || engines.length >= MAX_VEHICLE_ENGINES} onClick={() => onChange([...engines, { ...BLANK_ENGINE }])}>로켓 모터 추가</button>
  </section>
}
