import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PostMarkdown from '../src/components/posts/PostMarkdown'
import PanelVideo from '../src/components/panel/PanelVideo'
import Donate, { type DonateContent } from '../src/components/landing/Donate'
import type { Snapshot } from '../src/lib/content/snapshot'
import HeaderNav from '../src/components/ui/HeaderNav'
import Panel from '../src/components/panel/Panel'
import type { LandingPanel } from '../src/lib/panels'
import { readFileSync } from 'node:fs'
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/assets/logo_text_white.svg', () => ({ default: { src: '/assets/logo.svg', width: 180, height: 24 } }))

const fixture = vi.hoisted(() => ({ snapshot: { version: 'a', posts: [] } as unknown as Snapshot }))
vi.mock('@/lib/content/snapshot', () => ({ getSnapshot: () => fixture.snapshot }))
import { getFeed } from '../src/lib/posts/feed'

const attachments = [
  { kind: 'image' as const, src: '/assets/portrait.webp', title: '세로 사진', width: 512, height: 1024 },
  { kind: 'image' as const, src: '/assets/landscape.webp', title: '가로 사진', width: 960, height: 540 },
]

it.each(['', '![세로](/assets/portrait.webp)', '![세로][portrait]\n\n[portrait]: /assets/portrait.webp',
  ':::gallery{columns="2"}\n![세로](/assets/portrait.webp)\n\n![가로](/assets/landscape.webp)\n:::'])('reserves attachment dimensions in SSR: %s', content => {
  const html = renderToStaticMarkup(<PostMarkdown content={content} attachments={attachments} />)
  expect(html).toMatch(/<img[^>]*src="\/assets\/portrait.webp"[^>]*width="512"[^>]*height="1024"/)
  expect(html).toMatch(/<img[^>]*src="\/assets\/landscape.webp"[^>]*width="960"[^>]*height="540"/)
  expect(html.match(/src="\/assets\/portrait.webp"/g)).toHaveLength(1)
})

it('uses known proportions for gallery slots before hydration', () => {
  const html = renderToStaticMarkup(<PostMarkdown content="" attachments={attachments} />)
  expect(html).toContain('style="flex:0.5 1 0%"')
  expect(html).toContain('style="flex:1.7777777777777777 1 0%"')
})

it('keeps unknown external images without guessed dimensions', () => {
  const html = renderToStaticMarkup(<PostMarkdown content="![external](https://example.com/image.webp)" />)
  expect(html).toContain('src="https://example.com/image.webp"')
  expect(html).not.toContain('width=')
})

it('renders a video poster before hydration without requesting motion', () => {
  const props = { src: '/assets/video.mp4', width: 1920, height: 1080, first: true, poster: '/assets/poster.webp' }
  const html = renderToStaticMarkup(<PanelVideo {...props} />)
  expect(html).toContain('poster="/assets/poster.webp"')
  expect(html).not.toContain('src="/assets/video.mp4"')
})

it('provides the legacy support landing target only for nonempty Donate', () => {
  const empty: DonateContent = { intro: undefined, usageTitle: undefined, usageItems: [], quote: undefined, outro: undefined,
    current: 0, goal: 0, roundLabel: undefined, ctaLabel: undefined, ctaHref: undefined, thanks: [] }
  const shell = { id: 'donate', label: 'Support', index: 1 }
  expect(renderToStaticMarkup(<Donate {...shell} {...empty} />)).toBe('')
  expect(renderToStaticMarkup(<Donate {...shell} {...empty} intro="후원 안내" />)).toContain('id="support"')
})

it('shows the Thanks to list in Donate, alone or with other content, and hides it when empty', () => {
  const empty: DonateContent = { intro: undefined, usageTitle: undefined, usageItems: [], quote: undefined, outro: undefined,
    current: 0, goal: 0, roundLabel: undefined, ctaLabel: undefined, ctaHref: undefined, thanks: [] }
  const shell = { id: 'donate', label: 'Support', index: 1 }
  const alone = renderToStaticMarkup(<Donate {...shell} {...empty} thanks={['김후원', '(주)예시', '김후원']} />)
  expect(alone).toContain('id="support"')
  expect(alone).toContain('>Thanks to</h3>')
  expect(alone.match(/<li[^>]*>김후원<\/li>/g)).toHaveLength(2)
  expect(alone).toContain('(주)예시')
  expect(renderToStaticMarkup(<Donate {...shell} {...empty} intro="후원 안내" />)).not.toContain('Thanks to')
  expect(renderToStaticMarkup(<Donate {...shell} {...empty} thanks={['<script>x</script>']} />)).not.toContain('<script>x')
})

it('keeps mobile navigation available before hydration', () => {
  const html = renderToStaticMarkup(<HeaderNav items={[{ href: '/vehicles', label: 'Vehicles' }]} />)
  expect(html).toContain('href="/vehicles"')
  expect(html).not.toContain('data-enhanced=""')
})

it('hides a panel support CTA when Donate is disabled or empty', () => {
  const panel: LandingPanel = { id: 'p', mediaSrc: '/assets/image.webp', mime: 'image/webp', width: 100, height: 100, alt: '',
    focalX: 50, focalY: 50, scrim: 'none', anchor: 'center', heightMode: 'half', headline: 'Team', body: null, ctaHref: '#support', ctaLabel: '후원' }
  expect(renderToStaticMarkup(<Panel panel={panel} first supportAvailable={false} />)).not.toContain('href="#support"')
  expect(renderToStaticMarkup(<Panel panel={panel} first supportAvailable />)).toContain('href="#support"')
})

it('sorts a snapshot once while preserving date/source/id ties and refreshing the next revision', () => {
  const posts = ['z', 'a', 'b'].map((id, index) => ({ id, title: id, source: index === 2 ? 'legacy' : 'community', slug: id,
    displayDate: '2026-10-01', excerpt: '', thumb: null, published: true, contentMd: '' })) as Snapshot['posts']
  const sort = vi.spyOn(Array.prototype, 'sort')
  fixture.snapshot = { version: 'first', posts } as Snapshot
  expect(getFeed(0, 2).items.map(post => post.id)).toEqual(['a', 'z'])
  expect(getFeed(1, 2).items.map(post => post.id)).toEqual(['b'])
  expect(sort).toHaveBeenCalledTimes(1)
  sort.mockRestore()
  fixture.snapshot = { version: 'second', posts: [{ ...posts[0]!, id: 'new', displayDate: '2026-10-02' }] } as Snapshot
  expect(getFeed(0, 2).items.map(post => post.id)).toEqual(['new'])
  expect(getFeed(0, 2).hasNext).toBe(false)
})

it('measures repeated feed work using the current synthetic count and a growth fixture', () => {
  const current = JSON.parse(readFileSync(new URL('../fixtures/public.synthetic.json', import.meta.url), 'utf8')).posts.length as number
  const samples = [current, 10_000].map(count => {
    const posts = Array.from({ length: count }, (_, index) => ({ id: String(index).padStart(6, '0'), title: 'Fixture', source: 'community' as const,
      displayDate: '2026-10-01', excerpt: '', thumb: null, published: true as const, contentMd: '' }))
    const pages = Math.ceil(count / 15)
    const baselineStart = performance.now()
    for (let page = 0; page < pages; page++) posts.map(post => ({ id: post.id, href: `/posts/${post.id}`, title: post.title,
      displayDate: post.displayDate, source: post.source, excerpt: post.excerpt, thumb: post.thumb }))
      .sort((a, b) => b.displayDate.localeCompare(a.displayDate) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id)).slice(page * 15, (page + 1) * 15)
    const baselineMs = performance.now() - baselineStart
    fixture.snapshot = { version: `measure-${count}`, posts } as Snapshot
    const sort = vi.spyOn(Array.prototype, 'sort')
    const cachedStart = performance.now()
    for (let page = 0; page < pages; page++) getFeed(page, 15)
    const cachedMs = performance.now() - cachedStart
    expect(sort).toHaveBeenCalledTimes(1)
  sort.mockRestore()
    return { count, pages, baselineMapItems: count * pages, cachedMapItems: count, baselineMs, cachedMs }
  })
  console.log('Synthetic feed measurement (single process; not a full Next build):', JSON.stringify(samples))
})

import { groupBySquad, memberAffiliation, primarySquadKey, type MemberDto } from '../src/app/(public)/member/_data'
import MemberCard from '../src/components/member/MemberCard'

it('shows every assigned department on the member card in either department section', () => {
  const member: MemberDto = { id: 'member', name: '테스트 부원', role: null, squad: null,
    departmentIds: ['flight', 'propulsion'], school: null, bioMd: null, imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  const departments = [
    { id: 'flight', name: '비행제어부', sortOrder: 0 },
    { id: 'propulsion', name: '추진공학부', sortOrder: 1 },
  ]
  const groups = groupBySquad([member], departments)
  expect(groups).toHaveLength(2)
  for (const group of groups) {
    const html = renderToStaticMarkup(<MemberCard member={group.members[0]!}
      departmentLabel={memberAffiliation(member, departments, group.squad ?? '기타')} />)
    expect(html).toContain('비행제어부 · 추진공학부')
  }
})

it('shows the member position title only when one is set', () => {
  const base: MemberDto = { id: 'member', name: '테스트 부원', role: '이관된 역할 문구', squad: '비행제어부',
    school: '테스트고', bioMd: null, imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  const titled = renderToStaticMarkup(<MemberCard member={{ ...base, positionTitle: '총괄' }} departmentLabel="비행제어부" />)
  expect(titled).toMatch(/테스트 부원<\/p><p class="[^"]*positionTitle[^"]*">총괄<\/p>/)
  expect(titled).toContain('테스트고')
  const plain = renderToStaticMarkup(<MemberCard member={{ ...base, positionTitle: null }} departmentLabel="비행제어부" />)
  expect(plain).not.toContain('positionTitle')
  expect(plain).not.toContain('이관된 역할 문구')
})

it('shows a multi-department member biography only in the representative slot', () => {
  const departments = [
    { id: 'lead', name: '총괄', sortOrder: 0, leadMemberId: 'member' },
    { id: 'propulsion', name: '추진공학부', sortOrder: 2 },
  ]
  const member: MemberDto = { id: 'member', name: '테스트 대표', role: null, squad: null, departmentIds: ['propulsion', 'lead'],
    positionTitle: '대표', school: '테스트고', bioMd: '대표 소개글', imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  expect(primarySquadKey(member, departments)).toBe('squad:lead')
  const groups = groupBySquad([member], departments)
  const html = groups.map(group => renderToStaticMarkup(<MemberCard member={group.members[0]!}
    departmentLabel={memberAffiliation(member, departments, group.squad ?? '기타')}
    compact={primarySquadKey(member, departments) !== group.key} />))
  expect(groups.map(group => group.key)).toEqual(['squad:lead', 'squad:propulsion'])
  expect(html[0]).toContain('대표 소개글')
  expect(html[0]).toContain('테스트고')
  expect(html[1]).not.toContain('대표 소개글')
  expect(html[1]).not.toContain('테스트고')
  expect(html[1]).toContain('테스트 대표')
  expect(html[1]).toContain('>대표<')
})

it('uses the first selected department as the representative slot when the member leads none', () => {
  const departments = [{ id: 'a', name: 'A', sortOrder: 0 }, { id: 'b', name: 'B', sortOrder: 1 }]
  const member: MemberDto = { id: 'm', name: 'n', role: null, squad: null, departmentIds: ['b', 'a'], school: null, bioMd: 'x', imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  expect(primarySquadKey(member, departments)).toBe('squad:b')
  expect(primarySquadKey({ ...member, departmentIds: undefined, squads: ['옛 부서', '다른'] }, departments)).toBe('squad:옛 부서')
})

it('renders member biography Markdown while blocking embedded images and raw HTML', () => {
  const member: MemberDto = { id: 'member', name: '테스트 부원', role: null, squad: '비행제어부',
    school: null, bioMd: '**비행 제어**를 담당합니다.\n\n![개인 사진](https://example.com/private.webp)\n\n<img src="https://example.com/raw.webp">',
    imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  const html = renderToStaticMarkup(<MemberCard member={member} departmentLabel="비행제어부" />)
  expect(html).toContain('테스트 부원')
  expect(html).toContain('<strong>비행 제어</strong>를 담당합니다.')
  expect(html).toContain('data-bio=""')
  expect(html).not.toContain('https://example.com/')
})

it.each([null, '', '   \n'])('omits the biography area for empty member introductions: %s', bioMd => {
  const member: MemberDto = { id: 'member', name: '테스트 부원', role: null, squad: null,
    school: null, bioMd, imageSrc: '/assets/img/member/profile.webp', hasPhoto: false }
  const html = renderToStaticMarkup(<MemberCard member={member} departmentLabel="제작부" />)
  expect(html).not.toContain('data-bio')
  expect(html).toContain('테스트 부원')
})
it('moves only each department leader first while preserving all remaining order and roles', () => {
  const a = '123e4567-e89b-42d3-a456-426614174010', b = '123e4567-e89b-42d3-a456-426614174011'
  const member = (id: string, departmentIds: string[]): MemberDto => ({ id, name: id, role: 'original', squad: null, departmentIds, school: null, bioMd: null, imageSrc: '', hasPhoto: false })
  const people = [member('first', [a, b]), member('second', [a, b]), member('third', [a, b]), member('none', [])]
  const departments = [{ id: b, name: 'B', sortOrder: 1, leadMemberId: 'second' }, { id: a, name: 'A', sortOrder: 0, leadMemberId: 'third' }]
  const groups = groupBySquad(people, departments)
  expect(groups.map(group => [group.squad, group.members.map(person => person.id)])).toEqual([
    ['A', ['third', 'first', 'second']], ['B', ['second', 'first', 'third']], [null, ['none']],
  ])
  expect(people.map(person => person.id)).toEqual(['first', 'second', 'third', 'none'])
  expect(groups.flatMap(group => group.members).every(person => person.role === 'original')).toBe(true)
  for (const leadMemberId of [null, undefined, 'missing']) {
    expect(groupBySquad(people, [{ ...departments[1]!, leadMemberId }])[0]!.members.map(person => person.id)).toEqual(['first', 'second', 'third'])
  }
  expect(groupBySquad(people.filter(person => person.id !== 'third'), departments)[0]!.members.map(person => person.id)).toEqual(['first', 'second'])
})

it('keeps colon text that remark-directive would parse as directives', () => {
  const html = renderToStaticMarkup(<PostMarkdown content={'시험 결과:성공, 비율 3:2, 14:30 발사\n\n::leaf\n\n:::gallery{columns=2}\n![a](/media/a.webp)\n![b](/media/b.webp)\n:::'} />)
  expect(html).toContain('시험 결과:성공, 비율 3:2, 14:30 발사')
  expect(html).toContain('::leaf')
  expect(html).not.toMatch(/<p>[^<]*<div/)
  expect(html).toContain('data-gallery') // 기존 갤러리 마크업 식별자에 맞춰 조정
})

it('unwraps disallowed mission elements instead of dropping their text', () => {
  const html = renderToStaticMarkup(<PostMarkdown content={'a ~~b~~ c\n\n# Big\n\n#### small'} allowedElements={['p', 'h2', 'h3', 'del']} />)
  expect(html).toContain('<del>b</del>')
  expect(html).toContain('Big')
  expect(html).toContain('small')
  expect(html).not.toContain('<h1>')
})

it('previews only PDFs the publication exported, without a sandbox, and leaves other PDF links as links', async () => {
  const published = new Set(['https://media.example/published/9b0d5f1e-1c3f-4c55-9a5c-0d5f3a2e7b11/abc.pdf'])
  const html = renderToStaticMarkup(<PostMarkdown publishedPdfs={published} content={[
    '[보고서](https://media.example/published/9b0d5f1e-1c3f-4c55-9a5c-0d5f3a2e7b11/abc.pdf "icaros:pdf")',
    '[예전 링크](https://media.example/published/9b0d5f1e-1c3f-4c55-9a5c-0d5f3a2e7b11/abc.pdf)',
    '[외부](https://other.example/file.pdf "icaros:pdf")',
    '[일반 링크](https://other.example/page)',
  ].join('\n\n')} />)
  expect(html.match(/<iframe/g)).toHaveLength(2)
  expect(html).not.toContain('sandbox')
  expect(html).not.toMatch(/<iframe[^>]*other\.example/)
  expect(html).toContain('<a href="https://other.example/file.pdf">외부</a>')
  expect(html).toContain('<a href="https://other.example/page">일반 링크</a>')
  // Without the published list (posts), PDF previews keep the sandboxed frame as before.
  expect(renderToStaticMarkup(<PostMarkdown content={'[보고서](https://media.example/a.pdf "icaros:pdf")'} />)).toContain('sandbox=""')
})

it('embeds YouTube only from a bare video ID through youtube-nocookie', async () => {
  const { default: YouTubeEmbed } = await import('../src/components/media/YouTubeEmbed')
  const html = renderToStaticMarkup(<YouTubeEmbed id="dQw4w9WgXcQ" title="시험 발사" />)
  expect(html).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"')
  expect(html).toContain('referrerPolicy="strict-origin-when-cross-origin"')
  for (const id of [null, undefined, '', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXc"', 'javascript:alert(1)']) {
    expect(renderToStaticMarkup(<YouTubeEmbed id={id} title="x" />)).toBe('')
  }
})

it('post attachments preview exported PDFs and keep videos and external PDFs as before', () => {
  const pdf = 'https://media.example/published/9b0d5f1e-1c3f-4c55-9a5c-0d5f3a2e7b11/abc.pdf'
  const html = renderToStaticMarkup(<PostMarkdown content="본문" publishedPdfs={new Set([pdf])} attachments={[
    { kind: 'pdf', src: pdf, title: '발표 자료' },
    { kind: 'pdf', src: 'https://other.example/x.pdf', title: '외부 자료' },
    { kind: 'video', src: 'https://media.example/published/9b0d5f1e-1c3f-4c55-9a5c-0d5f3a2e7b12/v.mp4', title: '영상' },
  ]} />)
  expect(html).toMatch(new RegExp(`<iframe[^>]*src="${pdf}"`))
  expect(html.match(/<iframe/g)).toHaveLength(1)
  expect(html).not.toContain('sandbox')
  expect(html).toContain('<a href="https://other.example/x.pdf">외부 자료</a>')
  expect(html).toContain('<video')
})
