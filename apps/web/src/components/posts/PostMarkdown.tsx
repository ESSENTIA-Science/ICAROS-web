/* eslint-disable @next/next/no-img-element -- 정적 스냅샷의 승인된 URL을 그대로 렌더링한다. */
import { Children, isValidElement, type ComponentProps, type ImgHTMLAttributes, type ReactElement, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkDirective from 'remark-directive'
import PostImageGallery, { type GalleryImage } from './PostImageGallery'
import { remarkGallery } from '../../lib/markdown/gallery'
import { remarkRestoreTextDirectives } from '../../lib/markdown/restoreTextDirectives'
import BodyMedia, { bodyMediaKind, publicBodyMediaUrl } from './BodyMedia'
import { remarkPostAttachments, type BodyAttachment } from './remarkPostAttachments'

function MarkdownImage({ src, alt, title, width, height }: ComponentProps<'img'>) {
  return src ? <img src={src} alt={alt ?? ''} title={title} width={width} height={height} loading="lazy" decoding="async" /> : null
}

function imageDimension(value: string | number | undefined): number | undefined {
  const dimension = Number(value)
  return Number.isSafeInteger(dimension) && dimension > 0 ? dimension : undefined
}

function isImage(node: ReactNode): node is ReactElement<ImgHTMLAttributes<HTMLImageElement>> {
  return isValidElement<ImgHTMLAttributes<HTMLImageElement>>(node) && (node.type === 'img' || node.type === MarkdownImage)
}

function Paragraph({ children }: ComponentProps<'p'>) {
  const nodes = Children.toArray(children).filter(child => typeof child !== 'string' || child.trim())
  const images = nodes.filter(isImage)
  const galleryImages = images.map(image => ({ src: typeof image.props.src === 'string' ? image.props.src : '', alt: image.props.alt ?? '', caption: image.props.title,
    width: imageDimension(image.props.width), height: imageDimension(image.props.height) }))
  if (galleryImages.length > 1 && galleryImages.length === nodes.length && galleryImages.every(image => image.src)) {
    return <PostImageGallery images={galleryImages} />
  }
  return <p>{children}</p>
}

function collectImages(node: ReactNode): GalleryImage[] {
  if (!isValidElement<ImgHTMLAttributes<HTMLImageElement>>(node)) return []
  if (node.type === 'img' || node.type === MarkdownImage) return typeof node.props.src === 'string' ? [{ src: node.props.src, alt: node.props.alt ?? '', caption: node.props.title ?? '',
    width: imageDimension(node.props.width), height: imageDimension(node.props.height) }] : []
  return Children.toArray(node.props.children).flatMap(collectImages)
}

function GalleryBlock({ children, ...props }: ComponentProps<'div'>) {
  const columns = Number(props['data-gallery-columns' as keyof typeof props])
  if (![1, 2, 3].includes(columns)) return <div {...props}>{children}</div>
  const align = props['data-gallery-align' as keyof typeof props]
  const images = Children.toArray(children).flatMap(collectImages)
  return images.length ? <PostImageGallery images={images} columns={columns as 1 | 2 | 3} align={align === 'left' || align === 'right' ? align : 'center'} /> : null
}

function linkLabel(node: ReactNode): string {
  return Children.toArray(node).map(child => typeof child === 'string' || typeof child === 'number' ? String(child)
    : isValidElement<{ children?: ReactNode }>(child) ? linkLabel(child.props.children) : '').join('') || '본문 첨부'
}

function MarkdownLink({ href, title, children, ...props }: ComponentProps<'a'> & { 'data-body-media-poster'?: string }) {
  const kind = bodyMediaKind(title)
  const src = kind ? publicBodyMediaUrl(href) : null
  return kind && src ? <BodyMedia src={src} kind={kind} label={linkLabel(children)} posterSrc={props['data-body-media-poster']}>{children}</BodyMedia> : <a href={href} title={title}>{children}</a>
}

/** A published PDF upload: the snapshot stores media as `published/<id>/<sha256>.pdf` on the public media origin. */
export function isPublishedPdf(src: string): boolean {
  try { return new URL(src, 'https://icaros.kr').pathname.toLowerCase().endsWith('.pdf') } catch { return false }
}

/**
 * 본문과 첨부의 PDF 링크를 그 자리에서 미리 보여 준다. 임무 본문은 예전에 PDF 를 제목 없는 링크로 넣었고, 지금은 icaros:pdf 표식을 단다.
 * 미리보기 창은 이번 게시가 내보낸 PDF(스냅샷 media 목록에 있는 주소)에만 연다. 그 밖의 주소는 링크로만 둔다.
 */
function pdfPreviewLink(published: ReadonlySet<string>) {
  return function PdfPreviewLink(props: ComponentProps<'a'> & { 'data-body-media-poster'?: string }) {
    const kind = bodyMediaKind(props.title)
    const src = kind === null || kind === 'pdf' ? publicBodyMediaUrl(props.href) : null
    if (!src || !isPublishedPdf(src) || !published.has(src)) {
      return kind === 'pdf' ? <a href={props.href}>{props.children}</a> : <MarkdownLink {...props} />
    }
    return <BodyMedia src={src} kind="pdf" label={linkLabel(props.children)} verifiedPdf>{props.children}</BodyMedia>
  }
}

export default function PostMarkdown({ content, allowedElements, attachments, publishedPdfs }: {
  content: string; allowedElements?: string[]; attachments?: readonly BodyAttachment[]
  /** Published media URLs; PDF links to them render as an in-page viewer. */
  publishedPdfs?: ReadonlySet<string>
}) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkDirective, remarkRestoreTextDirectives, [remarkPostAttachments, attachments], remarkGallery]} skipHtml allowedElements={allowedElements} unwrapDisallowed={allowedElements !== undefined}components={{ p: Paragraph, div: GalleryBlock, img: MarkdownImage, a: publishedPdfs ? pdfPreviewLink(publishedPdfs) : MarkdownLink }}>{content}</ReactMarkdown>
}
