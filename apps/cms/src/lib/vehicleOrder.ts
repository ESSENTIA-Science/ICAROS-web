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
