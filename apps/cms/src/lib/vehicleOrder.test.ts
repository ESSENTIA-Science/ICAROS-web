import { describe, expect, it } from 'vitest'
import { moveVehicle } from './vehicleOrder'

const list = [{ id: 'a', version: '1' }, { id: 'b', version: '1' }, { id: 'c', version: '1' }]
describe('vehicle order', () => {
  it('moves one vehicle to a 1-based position and keeps the others in order', () => {
    expect(moveVehicle(list, 'a', 3)?.map(item => item.id)).toEqual(['b', 'c', 'a'])
    expect(moveVehicle(list, 'c', 1)?.map(item => item.id)).toEqual(['c', 'a', 'b'])
    expect(moveVehicle(list, 'b', 1)?.map(item => item.id)).toEqual(['b', 'a', 'c'])
  })
  it('returns null when nothing would change or the input is not a position', () => {
    expect(moveVehicle(list, 'a', 1)).toBeNull()
    expect(moveVehicle(list, 'x', 2)).toBeNull()
    for (const bad of [0, 4, 1.5, Number.NaN]) expect(moveVehicle(list, 'a', bad)).toBeNull()
  })
})
