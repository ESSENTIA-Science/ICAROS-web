import { useState } from 'react'
import { parseYoutubeInput, youtubeWatchUrl } from '../lib/youtube'

/**
 * YouTube 주소 입력. 올바른 주소일 때만 onChange 로 ID(또는 비우면 null)를 넘긴다.
 * 잘못된 값은 화면에만 남고 저장되지 않는다.
 */
export default function YouTubeField({ label, value, disabled, onChange }: {
  label: string; value: string | null | undefined; disabled?: boolean; onChange: (id: string | null) => void
}) {
  const [text, setText] = useState(value ? youtubeWatchUrl(value) : '')
  const parsed = parseYoutubeInput(text)
  return <div className="youtubeField">
    <label>{label}<input type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=..." disabled={disabled} value={text}
      aria-invalid={parsed === undefined} onChange={event => {
        setText(event.target.value)
        const next = parseYoutubeInput(event.target.value)
        if (next !== undefined) onChange(next)
      }} /></label>
    {parsed === undefined
      ? <p className="notice error" role="alert">YouTube 영상 주소(youtube.com 또는 youtu.be)만 넣을 수 있습니다. 이 값은 저장되지 않습니다.</p>
      : <small className="hint">{parsed ? `영상 ID ${parsed} · 사이트에서 바로 재생됩니다.` : '비워 두면 영상이 나오지 않습니다.'}</small>}
  </div>
}
