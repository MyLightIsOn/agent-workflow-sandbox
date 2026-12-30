import { describe, expect, it } from 'vitest'
import { hasDistinctNodes, isScores, isStoredScores, scoresError } from '@/lib/score/validate'
import type { Score, StoredScore } from '@/types/score'

const rules: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' }
const judged: Score = { nodeId: 'b', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 2, passed: false, reason: 'Curt.', model: 'openai/gpt-6-luna' }
const stored = (score: Score, lane = -1, row = -1): StoredScore => ({ ...score, lane, row })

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
  const single = { lanes: null, rows: null }
  const compare = { lanes: [0, 1], rows: null }
  const batch = { lanes: null, rows: [0, 1, 2] }

  it('has nothing to say about a single run with one score per node', () => {
    expect(scoresError([stored(rules), stored(judged)], single)).toBeNull()
    expect(scoresError([], batch)).toBeNull()
  })

  it('refuses a lane or a row on a single run, and two scores for one node', () => {
    expect(scoresError([stored(rules, 0)], single)).toBe('Invalid scores')
    expect(scoresError([stored(rules, -1, 0)], single)).toBe('Invalid scores')
    expect(scoresError([stored(rules), stored(rules)], single)).toBe('Invalid scores')
  })

  it('takes one score per node in each lane of a compare run', () => {
    expect(scoresError([stored(rules, 0), stored(judged, 0), stored(rules, 1)], compare)).toBeNull()
  })

  it('refuses, on a compare run, a lane it does not have, a row, no lane, and a repeat in a lane', () => {
    expect(scoresError([stored(rules, 2)], compare)).toBe('Invalid scores')
    expect(scoresError([stored(rules, 0, 0)], compare)).toBe('Invalid scores')
    expect(scoresError([stored(rules)], compare)).toBe('Invalid scores')
    expect(scoresError([stored(rules, 1), stored(rules, 1)], compare)).toBe('Invalid scores')
  })

  it('takes one score per node in each row of a batch', () => {
    expect(scoresError([stored(rules, -1, 0), stored(judged, -1, 0), stored(rules, -1, 2)], batch)).toBeNull()
  })

  it('refuses, on a batch, a row it does not have, a lane, no row, and a repeat in a row', () => {
    expect(scoresError([stored(rules, -1, 3)], batch)).toBe('Invalid scores')
    expect(scoresError([stored(rules, 0, 0)], batch)).toBe('Invalid scores')
    expect(scoresError([stored(rules)], batch)).toBe('Invalid scores')
    expect(scoresError([stored(rules, -1, 1), stored(rules, -1, 1)], batch)).toBe('Invalid scores')
  })
})

describe('hasDistinctNodes', () => {
  it('is false when a node is scored twice', () => {
    expect(hasDistinctNodes([rules, judged])).toBe(true)
    expect(hasDistinctNodes([rules, { ...rules, value: 0, passed: false }])).toBe(false)
  })
})
