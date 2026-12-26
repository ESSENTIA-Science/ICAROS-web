import { describe, expect, it } from 'vitest'
import { groupVehiclesByType, moveToGroupPosition, moveVehicle, moveWithinGroup } from './vehicleOrder'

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

describe('vehicle groups', () => {
  const types = [{ id: 'sat', name: '위성', position: 2 }, { id: 'rocket', name: '로켓', position: 1 }]
  const series = [{ id: 's-a', typeId: 'rocket' }, { id: 's-b', typeId: 'sat' }]
  const vehicles = [
    { id: 'v1', version: '1', series: 's-b' }, { id: 'v2', version: '1', series: 's-a' }, { id: 'v3', version: '1', series: 'gone' },
    { id: 'v4', version: '1', series: 's-a' }, { id: 'v5', version: '1', series: 's-b' }, { id: 'v6', version: '1', series: 's-a' },
  ]
  const typeOf = (v: { series: string }) => series.find(s => s.id === v.series)?.typeId ?? ''
  const ids = (list: { id: string }[] | null) => list?.map(item => item.id)

  it('groups by type in the type order, keeps the global order inside, and puts unknown series last', () => {
    expect(groupVehiclesByType(vehicles, types, series).map(g => [g.label, ids(g.items)])).toEqual([
      ['로켓', ['v2', 'v4', 'v6']], ['위성', ['v1', 'v5']], ['미분류', ['v3']],
    ])
    expect(groupVehiclesByType(vehicles.slice(0, 2), types, series).map(g => g.id)).toEqual(['rocket', 'sat'])
  })
  it('moves inside a group only; other groups keep their relative order', () => {
    expect(ids(moveWithinGroup(vehicles, typeOf, 'v6', 'v2', 'before'))).toEqual(['v1', 'v6', 'v2', 'v3', 'v4', 'v5'])
    expect(ids(moveWithinGroup(vehicles, typeOf, 'v2', 'v6', 'after'))).toEqual(['v1', 'v3', 'v4', 'v5', 'v6', 'v2'])
    expect(moveWithinGroup(vehicles, typeOf, 'v2', 'v1', 'before')).toBeNull()
    expect(moveWithinGroup(vehicles, typeOf, 'v2', 'v4', 'before')).toBeNull()
    expect(moveWithinGroup(vehicles, typeOf, 'v2', 'v2', 'after')).toBeNull()
  })
  it('moves to a 1-based position inside the group', () => {
    expect(ids(moveToGroupPosition(vehicles, typeOf, 'v6', 1))).toEqual(['v1', 'v6', 'v2', 'v3', 'v4', 'v5'])
    expect(ids(moveToGroupPosition(vehicles, typeOf, 'v2', 2))).toEqual(['v1', 'v3', 'v4', 'v2', 'v5', 'v6'])
    expect(ids(moveToGroupPosition(vehicles, typeOf, 'v5', 1))).toEqual(['v5', 'v1', 'v2', 'v3', 'v4', 'v6'])
    for (const bad of [0, 4, 1.5, Number.NaN]) expect(moveToGroupPosition(vehicles, typeOf, 'v2', bad)).toBeNull()
    expect(moveToGroupPosition(vehicles, typeOf, 'v2', 1)).toBeNull()
  })
})
