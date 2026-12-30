import { describe, expect, it } from 'vitest'
import { defaultScoreData, scoreCaption } from '@/lib/score/defaults'
import type { Score } from '@/types'

const score = (patch: Partial<Score>): Score =>
  ({ nodeId: 's', nodeName: 'Tone', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: '', ...patch })

describe('defaultScoreData', () => {
  it('starts in rule mode with no rules, and a mock judge on the given model', () => {
    expect(defaultScoreData('openai/gpt-6-luna')).toEqual({
      name: 'Score',
      mode: 'rules',
      rules: [],
      judge: { model: 'openai/gpt-6-luna', rubric: '', scale: 'pass-fail', passMark: 3, mode: 'mock' },
    })
  })
})

describe('scoreCaption', () => {
  it('is empty before a run', () => {
    expect(scoreCaption({})).toBeUndefined()
  })

  it('gives the score', () => {
    expect(scoreCaption({ lastScore: score({}) })).toBe('Pass')
    expect(scoreCaption({ lastScore: score({ value: 0, passed: false }) })).toBe('Fail')
    expect(scoreCaption({ lastScore: score({ scale: '1-5', value: 4 }) })).toBe('4 / 5')
  })

  it('says when a mock judge gave it', () => {
    expect(scoreCaption({ lastScore: score({ mode: 'judge', mock: true }) })).toBe('Pass · mock')
  })

  it('says when the judge gave none', () => {
    expect(scoreCaption({ scoreError: '429' })).toBe('Not scored')
  })
})
