import { describe, expect, it } from 'vitest'
import { groupNodeStats } from '@/lib/stats/group-node-stats'
import type { NodeStats } from '@/types'

const row = (nodeId: string, over: Partial<NodeStats> = {}): NodeStats => ({
  nodeId,
  nodeName: nodeId,
  nodeType: 'agent',
  status: 'completed',
  latencyMs: 100,
  promptTokens: 10,
  completionTokens: 5,
  costUsd: 0.001,
  ...over,
})

describe('groupNodeStats', () => {
  it('returns one entry per node with summed numbers', () => {
    const grouped = groupNodeStats([row('loop'), row('refiner'), row('loop'), row('refiner'), row('loop'), row('out')])
    expect(grouped.map(n => n.nodeId)).toEqual(['loop', 'refiner', 'out'])
    expect(grouped[0]).toMatchObject({ runs: 3, latencyMs: 300, promptTokens: 30, completionTokens: 15 })
    expect(grouped[0].costUsd).toBeCloseTo(0.003)
    expect(grouped[2].runs).toBe(1)
  })

  it('uses the last execution for status and error', () => {
    const [node] = groupNodeStats([
      row('a', { status: 'error', errorMessage: 'boom' }),
      row('a'),
    ])
    expect(node.status).toBe('completed')
    expect(node.errorMessage).toBeUndefined()
  })

  it('does not change its input', () => {
    const input = [row('a'), row('a')]
    groupNodeStats(input)
    expect(input[0].latencyMs).toBe(100)
  })
})
