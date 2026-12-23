import type { AutosaveStatus } from './useAutosave'

const two = (n: number) => String(n).padStart(2, '0')

/** Same words as the MSC CMS: changes save on their own, so the editor shows only where saving stands. */
export function saveStatusLabel(status: AutosaveStatus, savedAt: Date | null): string {
  switch (status) {
    case 'idle': return savedAt ? saveStatusLabel('saved', savedAt) : '변경 없음'
    case 'pending': return '저장 대기'
    case 'saving': return '저장 중'
    case 'saved': return savedAt ? `저장됨 ${two(savedAt.getHours())}:${two(savedAt.getMinutes())}` : '저장됨'
    case 'error': return '저장 실패, 다시 시도'
  }
}
