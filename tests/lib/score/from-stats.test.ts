import { describe, expect, it } from 'vitest'
import { lastScores } from '@/lib/score/from-stats'
import type { NodeStats, RunStats, Score } from '@/types'

const score = (nodeId: string, value: number): Score =>
  ({ nodeId, nodeName: nodeId, mode: 'judge', scale: '1-5', value, passed: value >= 3, reason: '' })
const entry = (nodeId: string, s?: Score): NodeStats => ({
  nodeId, nodeName: nodeId, nodeType: 'score', status: 'completed',
  latencyMs: 1, promptTokens: 0, completionTokens: 0, costUsd: 0, score: s,
})
const stats = (nodes: NodeStats[]): RunStats => ({
  provider: '', totalLatencyMs: 1, promptTokens: 0, completionTokens: 0, totalTokens: 0, totalCostUsd: 0, nodes,
})

describe('lastScores', () => {
  it('keeps the last pass of a node that ran more than once', () => {
    const run = stats([entry('s', score('s', 2)), entry('other'), entry('t', score('t', 4)), entry('s', score('s', 3)), entry('s', score('s', 5))])
    expect(lastScores(run)).toEqual([score('s', 5), score('t', 4)])
  })

  it('leaves out a node whose last pass was not scored', () => {
    expect(lastScores(stats([entry('s', score('s', 4)), entry('s')]))).toEqual([])
  })

  it('is empty for a run with no scoring node', () => {
    expect(lastScores(stats([entry('a'), entry('b')]))).toEqual([])
  })
})
