import { describe, expect, it } from 'vitest'
import { formatScore, passedAt } from '@/lib/score/format'

describe('formatScore', () => {
  it('says Pass or Fail on the pass/fail scale', () => {
    expect(formatScore({ scale: 'pass-fail', value: 1, passed: true })).toBe('Pass')
    expect(formatScore({ scale: 'pass-fail', value: 0, passed: false })).toBe('Fail')
  })

  it('gives the number out of five on the 1-5 scale', () => {
    expect(formatScore({ scale: '1-5', value: 4, passed: true })).toBe('4 / 5')
  })
})

describe('passedAt', () => {
  it('passes a 1-5 score at or above the pass mark', () => {
    expect(passedAt('1-5', 3, 3)).toBe(true)
    expect(passedAt('1-5', 2, 3)).toBe(false)
  })

  it('ignores the pass mark on the pass/fail scale', () => {
    expect(passedAt('pass-fail', 1, 3)).toBe(true)
    expect(passedAt('pass-fail', 0, 3)).toBe(false)
  })
})
