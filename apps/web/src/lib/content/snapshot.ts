import 'server-only'
import { readFileSync } from 'node:fs'
import { loadAndValidateSnapshot } from '../../../scripts/snapshot-contract.mjs'
import type { LandingPanel } from '@/lib/panels'
import type { RocketDetail } from '@/app/(public)/vehicles/_data'
import type { Department, MemberDto } from '@/app/(public)/member/_data'
import type { VehicleTaxonomy } from '@/components/rocket/series'
import { postPageCount } from '@/lib/posts/pagination'
import { visiblePosts } from '@/lib/posts/visible.mjs'

export type PublishedPost = {
  id: string
  forumPostId?: string
  slug?: string
  source: 'community' | 'legacy'
  title: string
  contentMd: string
  displayDate: string
  excerpt: string
  thumb: { kind: 'external' | 'media'; src: string } | null
  published: true
  attachments?: { kind: 'image' | 'pdf' | 'video'; src: string; title: string; posterSrc?: string | null; width?: number; height?: number }[]
}

export type PublishedMission = {
  id: string
  title: string
  launchDate: string
  vehicleName: string | null
  location: string
  outcome: 'success' | 'partial' | 'failure' | 'planned'
  summary: string
  bodyMd: string
  imageSrc: string | null
  /** YouTube video ID set in the CMS; absent in snapshots published before it existed. */
  youtubeId?: string | null
  published: true
}

export type Snapshot = {
  version: string
  publishedAt: string
  site: Record<string, string>
  sections: { id: string; label: string }[]
  panels: (LandingPanel & { published: true })[]
  taxonomy: VehicleTaxonomy
  vehicles: (RocketDetail & { published: true })[]
  departments?: Department[]
  members: (MemberDto & { published: true })[]
  posts: PublishedPost[]
  missions: PublishedMission[]
  media: Record<string, string>
}

let cached: Snapshot | undefined
let cachedPointer: string | undefined
export function getSnapshot(): Snapshot {
  let pointerValue: string | undefined
  let snapshotPath = process.env.ICAROS_SNAPSHOT
  let snapshotSha = process.env.ICAROS_SNAPSHOT_SHA256
  const scopedSha = (globalThis as typeof globalThis & {
    __icarosSnapshotContext?: { getStore(): string | undefined }
  }).__icarosSnapshotContext?.getStore()
  if (scopedSha !== undefined) {
    if (!/^[a-f0-9]{64}$/.test(scopedSha)) throw new Error('Invalid request snapshot SHA')
    pointerValue = scopedSha
    if (cached && cachedPointer === pointerValue) return cached
    snapshotPath = `/tmp/icaros-snapshot-${scopedSha}.json`
    snapshotSha = scopedSha
  } else if (process.env.ICAROS_RUNTIME_POINTER) {
    pointerValue = readFileSync(process.env.ICAROS_RUNTIME_POINTER, 'utf8')
    if (cached && cachedPointer === pointerValue) return cached
    const selected = JSON.parse(pointerValue) as { path: string; sha256: string }
    snapshotPath = selected.path
    snapshotSha = selected.sha256
    // Remember the pointer only after the selected snapshot passes validation.
  } else if (cached) return cached
  const data = loadAndValidateSnapshot(snapshotPath, snapshotSha) as Snapshot
  cached = data
  cachedPointer = pointerValue
  return data
}

export function exportedRoutes(): string[] {
  const snapshot = getSnapshot()
  const posts = visiblePosts(snapshot.posts)
  return [
    '/', '/vehicles', '/member', '/posts', '/missions',
    ...Array.from({ length: postPageCount(posts.length) - 1 }, (_, index) => `/posts/page/${index + 2}`),
    ...snapshot.taxonomy.types.map((type) => `/vehicles/types/${type.id}`),
    ...snapshot.taxonomy.series.map((series) => `/vehicles/types/${series.typeId}/${series.id}`),
    ...snapshot.vehicles.map((vehicle) => `/vehicles/${vehicle.slug}`),
    ...snapshot.missions.map((mission) => `/missions/${mission.id}`),
    ...posts.map((post) => post.source === 'legacy' ? `/posts/legacy/${post.slug}` : `/posts/${post.id}`),
  ]
}
