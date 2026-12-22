import type { VehicleEngine } from './api/types'

/** Same limits as the API and the rocket_engines columns (thrust numeric(10,2), burn time numeric(10,3)). */
export const MAX_VEHICLE_ENGINES = 12
const thrust = /^\d{1,8}(?:\.\d{1,2})?$/
const burnTime = /^\d{1,7}(?:\.\d{1,3})?$/
const positive = (value: unknown, pattern: RegExp) =>
  value === null || (typeof value === 'string' && pattern.test(value) && Number(value) > 0)

export const BLANK_ENGINE: VehicleEngine = { type: '', thrustN: null, burnTimeS: null, count: 1, mode: null }

export function validVehicleEngines(value: unknown): value is VehicleEngine[] {
  return Array.isArray(value) && value.length <= MAX_VEHICLE_ENGINES && value.every(item =>
    !!item && typeof item === 'object' && Object.keys(item).length === 5 &&
    typeof item.type === 'string' && item.type.trim().length > 0 && item.type.length <= 120 &&
    positive(item.thrustN, thrust) && positive(item.burnTimeS, burnTime) &&
    typeof item.count === 'number' && Number.isSafeInteger(item.count) && item.count >= 1 && item.count <= 99 &&
    (item.mode === null || (typeof item.mode === 'string' && item.mode.trim().length > 0 && item.mode.length <= 60)))
}

/** Which field of a row blocks saving, so the editor can say it next to the input. */
export function engineProblems(engine: VehicleEngine): Partial<Record<keyof VehicleEngine, string>> {
  const problems: Partial<Record<keyof VehicleEngine, string>> = {}
  if (!engine.type.trim()) problems.type = '모터 종류를 입력해 주세요.'
  if (!positive(engine.thrustN, thrust)) problems.thrustN = '0보다 큰 숫자를 소수 둘째 자리까지 입력해 주세요.'
  if (!positive(engine.burnTimeS, burnTime)) problems.burnTimeS = '0보다 큰 숫자를 소수 셋째 자리까지 입력해 주세요.'
  if (!Number.isSafeInteger(engine.count) || engine.count < 1 || engine.count > 99) problems.count = '1부터 99까지 입력해 주세요.'
  if (engine.mode !== null && !engine.mode.trim()) problems.mode = '공백만 넣을 수는 없습니다. 비우거나 글자를 입력해 주세요.'
  return problems
}
