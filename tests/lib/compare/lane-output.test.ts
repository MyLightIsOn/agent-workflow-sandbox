import { describe, expect, it } from 'vitest'
import { laneText, otherOutputs, resultNodes } from '@/lib/compare/lane-output'
import type { CompareLane, LaneOutput } from '@/types/compare-run'

const output = (nodeId: string, nodeType: string): LaneOutput => ({
  nodeId, nodeName: `Name of ${nodeId}`, nodeType, output: `text of ${nodeId}`,
})
const lane = (index: number, outputs: LaneOutput[]): CompareLane => ({
  index, model: 'openai/gpt-6-luna', displayName: 'Luna', status: 'completed', mode: 'mock',
  latencyMs: 5, promptTokens: 1, completionTokens: 2, costUsd: 0.1, agentCount: 1, preferred: false,
  outputs,
})

const failed = lane(0, [])
const first = lane(1, [output('a', 'agent'), output('r2', 'result')])
const second = lane(2, [output('p', 'prompt'), output('r1', 'result'), output('r2', 'result')])

describe('resultNodes', () => {
  it('lists the Result nodes of all lanes once each, in the order first seen', () => {
    expect(resultNodes([failed, first, second])).toEqual([
      { nodeId: 'r2', nodeName: 'Name of r2' },
      { nodeId: 'r1', nodeName: 'Name of r1' },
    ])
  })

  it('is the last output of the first lane that has any when no lane reached a Result node', () => {
    const lanes = [failed, lane(1, [output('p', 'prompt'), output('a', 'agent')]), lane(2, [output('p', 'prompt')])]
    expect(resultNodes(lanes)).toEqual([{ nodeId: 'a', nodeName: 'Name of a' }])
    expect(laneText(lanes[1], 'a')).toBe('text of a')
    expect(otherOutputs(lanes[1], 'a')).toEqual([output('p', 'prompt')])
  })

  it('is empty when no lane has an output', () => {
    expect(resultNodes([failed, lane(1, [])])).toEqual([])
  })
})

describe('laneText', () => {
  it('is what the node put out in that lane', () => {
    expect(laneText(second, 'r1')).toBe('text of r1')
  })

  it('is empty when the lane has no output from the node, or none at all', () => {
    expect(laneText(first, 'r1')).toBe('')
    expect(laneText(failed, 'r1')).toBe('')
  })
})

describe('otherOutputs', () => {
  it('leaves out the Result nodes', () => {
    expect(otherOutputs(second, 'r1')).toEqual([output('p', 'prompt')])
    expect(otherOutputs(failed, null)).toEqual([])
  })
})
