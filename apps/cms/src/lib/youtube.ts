/** The public site embeds only this ID through youtube-nocookie. The API and snapshot check the same shape. */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'])

/**
 * 운영진이 붙여 넣은 YouTube 주소에서 영상 ID만 꺼낸다. 빈 값은 영상 없음(null)이다.
 * youtube.com·youtu.be 주소와 ID 자체만 받는다. 다른 사이트 주소나 iframe 코드는 거절한다(undefined).
 */
export function parseYoutubeInput(input: string): string | null | undefined {
  const value = input.trim()
  if (!value) return null
  if (YOUTUBE_ID.test(value)) return value
  let url: URL
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`) } catch { return undefined }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.port) return undefined
  const host = url.hostname.toLowerCase()
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined
  if (host === 'youtu.be' || host === 'www.youtu.be') id = parts.length === 1 ? parts[0] : undefined
  else if (HOSTS.has(host)) {
    if (parts.length === 1 && parts[0] === 'watch') id = url.searchParams.get('v')
    else if (parts.length === 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0]!)) id = parts[1]
  }
  return typeof id === 'string' && YOUTUBE_ID.test(id) ? id : undefined
}

export const youtubeWatchUrl = (id: string) => `https://youtu.be/${id}`
