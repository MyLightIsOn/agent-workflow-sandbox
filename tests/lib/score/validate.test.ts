import { describe, expect, it } from 'vitest'
import { isScores, isStoredScores, scoresError } from '@/lib/score/validate'
import type { Score, StoredScore } from '@/types/score'

const rules: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' }
const judged: Score = { nodeId: 'b', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 2, passed: false, reason: 'Curt.', model: 'openai/gpt-6-luna' }
const stored = (score: Score, lane = -1, row = -1): StoredScore => ({ ...score, lane, row })
const single = { batch: false, compare: false }

describe('isScores', () => {
  it('takes a score from rules, from a judge on either scale, and a mock one', () => {
    expect(isScores([
      rules,
      { ...rules, value: 0, passed: false },
      judged,
      { ...judged, scale: 'pass-fail', value: 1, passed: true, mock: true },
      // On 1-5 the pass mark decides, so any value may pass or fail
      { ...judged, value: 1, passed: true },
    ])).toBe(true)
    expect(isScores([])).toBe(true)
  })

  it.each([
    ['a value off the pass/fail scale', { ...rules, value: 2 }],
    ['a value above 5', { ...judged, value: 6 }],
    ['a value below 1 on the 1-5 scale', { ...judged, value: 0 }],
    ['a value that is not whole', { ...judged, value: 2.5 }],
    ['a pass with a failing value', { ...rules, value: 0, passed: true }],
    ['a fail with a passing value', { ...rules, value: 1, passed: false }],
    ['a reason that is too long', { ...judged, reason: 'x'.repeat(10001) }],
    ['a reason that is not text', { ...judged, reason: null }],
    ['a model on a rules score', { ...rules, model: 'openai/gpt-6-luna' }],
    ['a rules score on the 1-5 scale', { ...rules, scale: '1-5', value: 3 }],
    ['no node id', { ...rules, nodeId: '' }],
    ['no node name', { ...rules, nodeName: undefined }],
    ['an unknown mode', { ...rules, mode: 'human' }],
    ['an unknown scale', { ...judged, scale: '1-10' }],
    ['a mock flag that is not a boolean', { ...judged, mock: 1 }],
    ['a passed flag that is not a boolean', { ...judged, passed: 'yes' }],
  ])('refuses %s', (_name, score) => {
    expect(isScores([score])).toBe(false)
  })

  it('refuses what is not a list of objects', () => {
    expect(isScores(undefined)).toBe(false)
    expect(isScores({})).toBe(false)
    expect(isScores([null])).toBe(false)
  })
})

describe('isStoredScores', () => {
  it('needs a lane and a row, each -1 or more', () => {
    expect(isStoredScores([stored(rules), stored(judged, 1, 3)])).toBe(true)
    expect(isStoredScores([rules])).toBe(false)
    expect(isStoredScores([stored(rules, -2)])).toBe(false)
    expect(isStoredScores([stored(rules, -1, 0.5)])).toBe(false)
  })
})

describe('scoresError', () => {
  it('has nothing to say about a single run with one score per node', () => {
    expect(scoresError([stored(rules), stored(judged)], single)).toBeNull()
    expect(scoresError([], { batch: true, compare: false })).toBeNull()
  })

  it('refuses scores on a batch or a compare run for now', () => {
    const message = 'Scores are not saved for batch or compare runs yet'
    expect(scoresError([stored(rules)], { batch: true, compare: false })).toBe(message)
    expect(scoresError([stored(rules)], { batch: false, compare: true })).toBe(message)
  })

  it('refuses a lane or a row on a single run, and two scores for one node', () => {
    expect(scoresError([stored(rules, 0)], single)).toBe('Invalid scores')
    expect(scoresError([stored(rules, -1, 0)], single)).toBe('Invalid scores')
    expect(scoresError([stored(rules), stored(rules)], single)).toBe('Invalid scores')
  })
})
