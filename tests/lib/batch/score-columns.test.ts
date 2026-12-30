import { describe, expect, it } from 'vitest'
import { emptyRow } from '@/lib/batch/run-row'
import { savedScoreColumns, scoreCell, scoreColumns, scoreHeader } from '@/lib/batch/score-columns'
import type { RowResult } from '@/lib/batch/types'
import type { Score } from '@/types/score'

const pass: Score = { nodeId: 'tone', nodeName: 'Tone', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'ok' }
const fail: Score = { ...pass, value: 0, passed: false, reason: 'no' }
const four: Score = { nodeId: 'depth', nodeName: 'Depth', mode: 'judge', scale: '1-5', value: 4, passed: true, reason: 'Good.', model: 'openai/gpt-6-luna' }
const row = (index: number, scores?: Score[], status: RowResult['status'] = 'done'): RowResult =>
  ({ ...emptyRow(index, ['q'], status), ...(scores ? { scores } : {}) })

const nodes = [
  { id: 'q', type: 'prompt', data: { name: 'Q' } },
  { id: 'tone', type: 'score', data: { name: 'Tone' } },
  { id: 'depth', type: 'score', data: { name: '' } },
  { id: 'out', type: 'result', data: { name: 'Answer' } },
]

describe('scoreColumns', () => {
  it('has one per Score node of the workflow, in its order, even when no row reached it', () => {
    expect(scoreColumns(nodes, [row(0)])).toEqual([
      { nodeId: 'tone', name: 'Tone' },
      { nodeId: 'depth', name: 'Score' },
    ])
  })

  it('adds a node only the rows know, under the name its score has', () => {
    expect(scoreColumns([nodes[1]], [row(0, [pass, four])])).toEqual([
      { nodeId: 'tone', name: 'Tone' },
      { nodeId: 'depth', name: 'Depth' },
    ])
  })

  it('is empty for a workflow without one', () => {
    expect(scoreColumns([nodes[0], nodes[3]], [row(0)])).toEqual([])
    expect(scoreColumns([], [])).toEqual([])
  })
})

describe('scoreColumns with two nodes of one name', () => {
  it('numbers the repeats, so the columns can be told apart', () => {
    const twins = [
      { id: 'a', type: 'score', data: { name: 'Check' } },
      { id: 'b', type: 'score', data: { name: 'Check' } },
      { id: 'c', type: 'score', data: { name: 'Check' } },
    ]
    expect(scoreColumns(twins, []).map((c) => c.name)).toEqual(['Check', 'Check (2)', 'Check (3)'])
  })
})

describe('savedScoreColumns', () => {
  it('has the columns of a saved batch with at least one score, the unreached node included', () => {
    expect(savedScoreColumns(nodes, [row(0, [pass]), row(1)])).toEqual([
      { nodeId: 'tone', name: 'Tone' },
      { nodeId: 'depth', name: 'Score' },
    ])
  })

  it('has none for a batch with no score at all: one saved before scores were kept looks the same', () => {
    expect(savedScoreColumns(nodes, [row(0), row(1, [])])).toEqual([])
  })
})

describe('scoreCell', () => {
  it('reads Pass, Fail or the number, and nothing for a row without the score', () => {
    expect(scoreCell(row(0, [pass]), 'tone')).toBe('Pass')
    expect(scoreCell(row(0, [fail]), 'tone')).toBe('Fail')
    expect(scoreCell(row(0, [four]), 'depth')).toBe('4')
    expect(scoreCell(row(0, [four]), 'tone')).toBe('')
    expect(scoreCell(row(0), 'tone')).toBe('')
  })
})

describe('scoreHeader', () => {
  const tone = { nodeId: 'tone', name: 'Tone' }

  it('is the name alone until a row is scored', () => {
    expect(scoreHeader(tone, [row(0), row(1, undefined, 'running')])).toBe('Tone')
  })

  it('counts the rows that passed among those scored', () => {
    const rows = [row(0, [pass]), row(1, [fail]), row(2, [pass]), row(3, undefined, 'error'), row(4, [four])]
    expect(scoreHeader(tone, rows)).toBe('Tone · 2 of 3 passed')
  })

  it('says so when a mock judge gave any of them', () => {
    const depth = { nodeId: 'depth', name: 'Depth' }
    expect(scoreHeader(depth, [row(0, [four]), row(1, [{ ...four, value: 2, passed: false, mock: true }])])).toBe('Depth · 1 of 2 passed · mock')
  })
})
