import { describe, expect, it } from 'vitest'
import { placedScores, scoresAt } from '@/lib/score/place'
import type { RowResult } from '@/lib/batch/types'
import type { CompareLane } from '@/types/compare-run'
import type { Score } from '@/types/score'

const rules: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' }
const judged: Score = { nodeId: 'b', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 2, passed: false, reason: 'Curt.', model: 'openai/gpt-6-luna' }
const lane = (index: number, scores?: Score[]) => ({ index, scores }) as CompareLane
const row = (index: number, scores?: Score[]) => ({ index, scores }) as RowResult

describe('placedScores', () => {
  it('gives the scores of a single run no lane and no row', () => {
    expect(placedScores({ scores: [rules, judged] })).toEqual([
      { ...rules, lane: -1, row: -1 },
      { ...judged, lane: -1, row: -1 },
    ])
  })

  it('keeps the lane and row a score from a file already has', () => {
    expect(placedScores({ scores: [{ ...rules, lane: 1, row: -1 }, { ...judged, lane: -1, row: 4 }] })).toEqual([
      { ...rules, lane: 1, row: -1 },
      { ...judged, lane: -1, row: 4 },
    ])
  })

  it('gives the scores of a lane its index', () => {
    expect(placedScores({ lanes: [lane(0, [rules]), lane(1), lane(2, [judged])] })).toEqual([
      { ...rules, lane: 0, row: -1 },
      { ...judged, lane: 2, row: -1 },
    ])
  })

  it('gives the scores of a row its index', () => {
    expect(placedScores({ rows: [row(3, [rules, judged]), row(5)] })).toEqual([
      { ...rules, lane: -1, row: 3 },
      { ...judged, lane: -1, row: 3 },
    ])
  })

  it('is empty for a run with none', () => {
    expect(placedScores({})).toEqual([])
    expect(placedScores({ lanes: null, rows: [] })).toEqual([])
  })
})

describe('scoresAt', () => {
  it('gives the scores of one lane or row, without the place', () => {
    const all = placedScores({ lanes: [lane(0, [rules]), lane(1, [judged])] })
    expect(scoresAt(all, 1, -1)).toEqual([judged])
    expect(scoresAt(all, 0, -1)).toEqual([rules])
    expect(scoresAt(all, -1, -1)).toEqual([])
  })
})
