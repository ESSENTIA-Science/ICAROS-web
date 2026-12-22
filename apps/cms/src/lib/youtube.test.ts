import { describe, expect, it } from 'vitest'
import { parseYoutubeInput } from './youtube'

describe('parseYoutubeInput', () => {
  it('extracts the video ID from YouTube addresses', () => {
    for (const input of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL1',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube.com/live/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', ' dQw4w9WgXcQ ',
    ]) expect(parseYoutubeInput(input), input).toBe('dQw4w9WgXcQ')
  })
  it('treats an empty value as no video', () => {
    expect(parseYoutubeInput('')).toBeNull()
    expect(parseYoutubeInput('   ')).toBeNull()
  })
  it('rejects other sites, iframe code and malformed IDs', () => {
    for (const input of [
      'https://vimeo.com/123456789', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>', 'javascript:alert(1)', 'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQQ', 'https://user:pw@youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/channel/UC1234567890',
      'https://www.youtube.com/embed/dQw4w9WgXcQ/extra', 'ftp://youtu.be/dQw4w9WgXcQ',
    ]) expect(parseYoutubeInput(input), input).toBeUndefined()
  })
})
