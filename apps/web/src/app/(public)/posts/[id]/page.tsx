import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import PostMarkdown from '@/components/posts/PostMarkdown'
import { getSnapshot } from '@/lib/content/snapshot'
import { publishedPdfUrls } from '@/lib/media/published-pdfs'
import { pageMetadata, excerptDescription } from '@/lib/seo'
import styles from './page.module.css'
export const dynamicParams = true
export const revalidate = 3600
export function generateStaticParams() {
  const posts = getSnapshot().posts.filter(post => post.source === 'community')
  return posts.map(post => ({ id: post.id }))
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const post = getSnapshot().posts.find(post => post.source === 'community' && post.id === id)
  return post ? pageMetadata({ title: post.title, description: excerptDescription(post.excerpt || post.contentMd, 'ICAROS의 제작·시험·발사 기록.'), path: `/posts/${id}`, image: post.thumb?.src, type: 'article' }) : { title: '기록을 찾을 수 없습니다', robots: { index: false } }
}
export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const post = getSnapshot().posts.find(post => post.source === 'community' && post.id === id)
  if (!post) notFound()
  return <section data-section-theme="ink" data-palette="mono" className={styles.section}>
    <article className={`container ${styles.inner}`}>
      <Link href="/posts" className={styles.back}>목록으로</Link>
      <h1 className={styles.title}>{post.title}</h1>
      <p className={styles.meta}><time dateTime={post.displayDate} className="num">{post.displayDate}</time></p>
      <div className={styles.prose}><PostMarkdown content={post.contentMd} attachments={post.attachments} publishedPdfs={publishedPdfUrls(getSnapshot())} /></div>
      <div className={styles.footer}><Link href="/posts" className={styles.back}>목록으로</Link>
      {post.forumPostId ? <a className={styles.link} href={`https://www.essentia-sci.org/community/${encodeURIComponent(post.forumPostId)}`} target="_blank" rel="noreferrer">ESSENTIA 커뮤니티에서 보기</a> : null}</div>
    </article>
  </section>
}
