import 'server-only'
import { getSnapshot } from '@/lib/content/snapshot'
export const MEMBER_PLACEHOLDER = '/assets/img/member/profile.webp'
export type MemberDto = { id: string; name: string; role: string | null; squad: string | null; squads?: string[]; departmentIds?: string[]; school: string | null; positionTitle?: string | null; bioMd: string | null; imageSrc: string; hasPhoto: boolean }
export type Department = { id: string; name: string; sortOrder: number; leadMemberId?: string | null }
export const listDepartmentsSafe = async (): Promise<readonly Department[]> => getSnapshot().departments ?? []
export type MemberSquad = { squad: string | null; key: string; members: MemberDto[] }
export const listMembersSafe = async (): Promise<MemberDto[]> => getSnapshot().members
export function memberAffiliation(member: MemberDto, departments: readonly Department[], fallback: string): string {
  const names = new Map(departments.map(department => [department.id.toLowerCase(), department.name]))
  const labels = member.departmentIds !== undefined
    ? member.departmentIds.map(id => names.get(id.toLowerCase())).filter((name): name is string => Boolean(name))
    : member.squads?.length ? member.squads : member.squad ? [member.squad] : []
  return [...new Set(labels)].join(' · ') || fallback
}
export function groupBySquad(members: readonly MemberDto[], departments: readonly Department[] = []): MemberSquad[] {
  const catalog = [...departments].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  const names = new Map(catalog.map(department => [department.id.toLowerCase(), department.name]))
  const groups = new Map<string, MemberDto[]>(); const unassigned: MemberDto[] = []
  for (const member of members) {
    const squads = member.departmentIds?.map(id => id.toLowerCase()) ?? member.squads ?? (member.squad ? [member.squad] : [])
    if (!squads.length) { unassigned.push(member); continue }
    for (const squad of new Set(squads)) {
      if (member.departmentIds !== undefined && !names.has(squad)) continue
      const bucket = groups.get(squad)
      if (bucket) bucket.push(member)
      else groups.set(squad, [member])
    }
  }
  for (const department of catalog) {
    const list = groups.get(department.id.toLowerCase())
    const index = list?.findIndex(member => member.id.toLowerCase() === department.leadMemberId?.toLowerCase()) ?? -1
    if (list && index > 0) list.unshift(...list.splice(index, 1))
  }
  const order = new Map(catalog.map((department, index) => [department.id.toLowerCase(), index]))
  const out: MemberSquad[] = [...groups].sort(([a], [b]) =>
    (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER))
    .map(([squad, list]) => ({ squad: names.get(squad) ?? squad, key: `squad:${squad}`, members: list }))
  if (unassigned.length) out.push({ squad: null, key: 'unassigned', members: unassigned })
  return out
}

/**
 * 한 멤버가 여러 부서 칸에 나올 때 소개글·소속·학교를 보여 줄 **대표 칸** 하나를 고른다.
 * 1) 그 멤버가 리더(맨 위 표시)로 지정된 부서 중 부서 순서가 가장 앞인 칸
 * 2) 없으면 멤버가 고른 부서 순서(departmentIds)의 첫 칸 — 화면에 실제로 그려지는 칸만 센다
 * 3) 부서 ID 가 없는 옛 스냅샷은 squads/squad 의 첫 칸
 * 반환값은 groupBySquad 의 key 와 같은 형식이다.
 */
export function primarySquadKey(member: MemberDto, departments: readonly Department[] = []): string {
  const known = new Set(departments.map(department => department.id.toLowerCase()))
  const own = member.departmentIds?.map(id => id.toLowerCase()).filter(id => known.has(id))
  if (member.departmentIds !== undefined) {
    const lead = [...departments].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
      .find(department => department.leadMemberId?.toLowerCase() === member.id.toLowerCase() && own?.includes(department.id.toLowerCase()))
    if (lead) return `squad:${lead.id.toLowerCase()}`
    return own?.[0] ? `squad:${own[0]}` : 'unassigned'
  }
  const first = member.squads?.[0] ?? member.squad
  return first ? `squad:${first}` : 'unassigned'
}
