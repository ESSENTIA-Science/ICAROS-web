import { expect, it } from 'vitest'
import { saveStatusLabel } from './saveStatus'

it('uses the MSC CMS save status words', () => {
  expect(saveStatusLabel('idle', null)).toBe('변경 없음')
  expect(saveStatusLabel('pending', null)).toBe('저장 대기')
  expect(saveStatusLabel('saving', null)).toBe('저장 중')
  expect(saveStatusLabel('saved', null)).toBe('저장됨')
  expect(saveStatusLabel('saved', new Date(2026, 11, 24, 9, 5))).toBe('저장됨 09:05')
  expect(saveStatusLabel('error', null)).toBe('저장 실패, 다시 시도')
})

it('keeps showing the last save time once the editor is clean again', () => {
  expect(saveStatusLabel('idle', new Date(2026, 11, 24, 14, 30))).toBe('저장됨 14:30')
})
