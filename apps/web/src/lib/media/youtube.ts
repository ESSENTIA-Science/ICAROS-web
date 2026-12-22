/** A YouTube video ID as stored by the CMS. The snapshot contract checks the same shape. */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

export function youtubeId(value: unknown): string | null {
  return typeof value === 'string' && YOUTUBE_ID.test(value) ? value : null
}

/** The only iframe URL the public site builds for videos: privacy-enhanced mode, no related videos from other channels. */
export function youtubeEmbedUrl(id: string): string {
  if (!YOUTUBE_ID.test(id)) throw new Error('Invalid YouTube video ID')
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0`
}
