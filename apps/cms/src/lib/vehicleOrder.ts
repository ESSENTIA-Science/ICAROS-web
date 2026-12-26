export type OrderItem = { id: string; version: string }

/** `position` is 1-based, as shown to the operator. Returns null when the move is invalid or changes nothing. */
export function moveVehicle<T extends OrderItem>(list: readonly T[], id: string, position: number): T[] | null {
  const from = list.findIndex(item => item.id === id)
  if (from < 0 || !Number.isInteger(position) || position < 1 || position > list.length || position - 1 === from) return null
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(position - 1, 0, moved!)
  return next
}

export type VehicleGroup<T> = { id: string; label: string; items: T[] }
type Classified = { id: string; name?: string; position?: number; typeId?: string | null }

/** 기체 종류(분류)마다 묶는다. 묶음 순서는 분류의 표시 순서, 묶음 안은 전체 기체 순서를 그대로 따른다. 분류를 찾지 못한 기체는 맨 뒤 '미분류'에 모은다. */
export function groupVehiclesByType<T extends { id: string; series: string }>(list: readonly T[], types: readonly Classified[], series: readonly Classified[]): VehicleGroup<T>[] {
  const typeOfSeries = new Map(series.map(item => [item.id, item.typeId ?? '']))
  const ordered = [...types].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  const groups = new Map<string, VehicleGroup<T>>(ordered.map(type => [type.id, { id: type.id, label: type.name ?? type.id, items: [] }]))
  const unclassified: VehicleGroup<T> = { id: '', label: '미분류', items: [] }
  for (const vehicle of list) (groups.get(typeOfSeries.get(vehicle.series) ?? '') ?? unclassified).items.push(vehicle)
  return [...groups.values(), unclassified].filter(group => group.items.length > 0)
}

/**
 * 같은 묶음 안에서 `id` 를 `targetId` 앞(before) 또는 뒤(after)로 옮긴 전체 순서를 돌려준다.
 * 다른 묶음의 기체 위치는 바뀌지 않는다. 묶음이 다르거나 아무것도 바뀌지 않으면 null.
 */
export function moveWithinGroup<T extends OrderItem>(list: readonly T[], groupOf: (item: T) => string, id: string, targetId: string, place: 'before' | 'after'): T[] | null {
  const moving = list.find(item => item.id === id)
  const target = list.find(item => item.id === targetId)
  if (!moving || !target || id === targetId || groupOf(moving) !== groupOf(target)) return null
  const next = list.filter(item => item.id !== id)
  const at = next.findIndex(item => item.id === targetId) + (place === 'after' ? 1 : 0)
  next.splice(at, 0, moving)
  // 묶음 안 순서가 그대로면(바로 옆 자리로 놓은 경우) 저장할 것이 없다
  const key = groupOf(moving)
  const before = list.filter(item => groupOf(item) === key).map(item => item.id).join()
  const after = next.filter(item => groupOf(item) === key).map(item => item.id).join()
  return before === after ? null : next
}

/** 묶음 안 1-based 위치로 옮긴다(위로 · 아래로 · 순서 번호 입력용). */
export function moveToGroupPosition<T extends OrderItem>(list: readonly T[], groupOf: (item: T) => string, id: string, position: number): T[] | null {
  const moving = list.find(item => item.id === id)
  if (!moving) return null
  const members = list.filter(item => groupOf(item) === groupOf(moving))
  const from = members.indexOf(moving)
  if (!Number.isInteger(position) || position < 1 || position > members.length || position - 1 === from) return null
  const target = members[position - 1]!
  return moveWithinGroup(list, groupOf, id, target.id, position - 1 > from ? 'after' : 'before')
}
