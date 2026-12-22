import { describe, expect, it } from 'vitest'
import { thanksNames } from './thanks'
import { resourceTabs } from './resources'

describe('thanks list', () => {
  it('reads one name per line like the public site, skipping blank lines', () => {
    expect(thanksNames(' 김후원 \n\n(주)예시\r\n  ')).toEqual(['김후원', '(주)예시'])
    expect(thanksNames('')).toEqual([])
  })
  it('has its own tab', () => {
    expect(resourceTabs.find(tab => tab.id === 'donation-thanks')?.label).toBe('Thanks to 명단')
  })
})
