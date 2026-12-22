import 'server-only'
import { isPublishedPdf } from '@/components/posts/PostMarkdown'
import type { Snapshot } from '@/lib/content/snapshot'

/** PDFs this publication exported. Only these open in the in-page viewer; any other PDF stays a plain link. */
export function publishedPdfUrls(snapshot: Pick<Snapshot, 'media'>): ReadonlySet<string> {
  return new Set(Object.values(snapshot.media).filter(isPublishedPdf))
}
