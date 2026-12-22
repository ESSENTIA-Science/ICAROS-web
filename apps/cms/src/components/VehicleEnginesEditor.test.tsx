import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import VehicleEnginesEditor from './VehicleEnginesEditor'
import Preview from './Preview'
import { editable } from '../lib/editor'
import { BLANK_ENGINE, engineProblems, validVehicleEngines } from '../lib/vehicleEngines'
import type { Rocket } from '../lib/api/types'

const engine = { type: 'KNSB I-class', thrustN: '420.5', burnTimeS: '1.85', count: 1, mode: null }
const rocket: Rocket = { id: 'icx2', version: 'v1', publishState: 'draft_saved', updatedAt: '2026-12-22T00:00:00.000Z',
  name: 'ICX-II', series: 'A', descriptionMd: '', maxAltitudeM: '', sizeM: '', payloadKg: '', specs: [] }

it('accepts the rows the API accepts and rejects what the table would refuse or round', () => {
  expect(validVehicleEngines([])).toBe(true)
  expect(validVehicleEngines(Array(12).fill(engine))).toBe(true)
  expect(validVehicleEngines([{ ...engine, thrustN: null, burnTimeS: null, mode: '단발' }])).toBe(true)
  expect(validVehicleEngines(Array(13).fill(engine))).toBe(false)
  for (const bad of [{ type: ' ' }, { thrustN: '0' }, { thrustN: '1.005' }, { thrustN: 'abc' }, { burnTimeS: '1.' },
    { count: 0 }, { count: Number.NaN }, { count: 100 }, { mode: '  ' }]) {
    expect(validVehicleEngines([{ ...engine, ...bad }])).toBe(false)
  }
  expect(validVehicleEngines([BLANK_ENGINE])).toBe(false)
  expect(engineProblems(BLANK_ENGINE)).toEqual({ type: '모터 종류를 입력해 주세요.' })
})

it('shows the add button, every field for each motor, and stops at twelve', () => {
  const html = renderToStaticMarkup(<VehicleEnginesEditor engines={[engine, { ...engine, thrustN: '0' }]} onChange={() => {}} />)
  expect(html).toMatch(/<button[^>]*>로켓 모터 추가<\/button>/)
  for (const label of ['모터 2 종류', '모터 2 추력', '모터 2 연소 시간', '모터 2 개수', '모터 2 연소 방식', '모터 2 삭제', '모터 1 아래로']) expect(html).toContain(label)
  expect(html).toContain('0보다 큰 숫자를 소수 둘째 자리까지 입력해 주세요.')
  const full = renderToStaticMarkup(<VehicleEnginesEditor engines={Array(12).fill(engine)} onChange={() => {}} />)
  expect(full).toMatch(/<button[^>]*disabled=""[^>]*>로켓 모터 추가<\/button>/)
})

it('edits engines only when the API reports them, so an older API never receives the field', () => {
  expect('engines' in editable('rockets', rocket)).toBe(false)
  const withEngines = editable('rockets', { ...rocket, engines: [engine] })
  expect(withEngines.engines).toEqual([engine])
  expect(withEngines.engines).not.toBe((rocket as Rocket & { engines?: unknown }).engines)
})

it('previews motors as the public thrust table will list them', () => {
  const html = renderToStaticMarkup(<Preview kind="rockets" draft={editable('rockets', { ...rocket, engines: [engine, { ...engine, type: 'Booster', thrustN: null }] })} />)
  expect(html).toContain('420.5 Ns')
  expect(html).toContain('Booster')
  expect(html).toContain('—')
})
