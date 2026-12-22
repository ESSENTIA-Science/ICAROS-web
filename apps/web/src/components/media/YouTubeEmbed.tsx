import { youtubeEmbedUrl, youtubeId } from '@/lib/media/youtube'
import styles from './YouTubeEmbed.module.css'

/**
 * YouTube 영상 하나. CMS 는 URL 에서 ID 만 뽑아 저장하고, 여기서는 그 ID 로 youtube-nocookie 주소만 만든다.
 * 임의의 iframe 주소는 이 경로로 들어올 수 없다. ID 가 아니면 아무것도 그리지 않는다.
 */
export default function YouTubeEmbed({ id, title, className }: { id: string | null | undefined; title: string; className?: string }) {
  const valid = youtubeId(id)
  if (!valid) return null
  return <figure className={`${styles.frame}${className ? ` ${className}` : ''}`} data-youtube-embed={valid}>
    <iframe
      className={styles.iframe}
      src={youtubeEmbedUrl(valid)}
      title={`${title} 영상`}
      loading="lazy"
      // YouTube 는 리퍼러가 없으면 임베드 재생을 거절한다(오류 153). 출처만 보낸다.
      referrerPolicy="strict-origin-when-cross-origin"
      allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
    />
  </figure>
}
