import { describe, expect, it } from 'vitest'
import { summaryText } from '@/lib/score/summary'

describe('summaryText', () => {
  it('is empty for a run with no scores', () => {
    expect(summaryText(null)).toBe('')
    expect(summaryText(undefined)).toBe('')
  })

  it('is the score itself when the run has one', () => {
    expect(summaryText({ count: 1, passed: 1, mock: false, only: { scale: 'pass-fail', value: 1, passed: true } })).toBe('Pass')
    expect(summaryText({ count: 1, passed: 0, mock: false, only: { scale: 'pass-fail', value: 0, passed: false } })).toBe('Fail')
    expect(summaryText({ count: 1, passed: 1, mock: false, only: { scale: '1-5', value: 4, passed: true } })).toBe('4 / 5')
  })

  it('counts the passes when the run has several', () => {
    expect(summaryText({ count: 4, passed: 3, mock: false })).toBe('3 of 4 passed')
  })

  it('says when a mock judge gave any of them', () => {
    expect(summaryText({ count: 2, passed: 2, mock: true })).toBe('2 of 2 passed · mock')
    expect(summaryText({ count: 1, passed: 1, mock: true, only: { scale: '1-5', value: 3, passed: true } })).toBe('3 / 5 · mock')
  })
})
