import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { NodeStats, RunStats, TypedNode } from '@/types'
import { buildCompareSave } from '@/lib/compare/build-save'
import { isCompareLanes } from '@/lib/compare/validate'
import type { LaneRun } from '@/lib/execution/compare-runner'

const node = (id: string, type: string, data: object = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } }) as TypedNode

const nodeStats = (nodeId: string, status: NodeStats['status'], errorMessage?: string): NodeStats => ({
  nodeId, nodeName: nodeId, nodeType: 'agent', status, latencyMs: 0,
  promptTokens: 0, completionTokens: 0, costUsd: 0, errorMessage,
})

const lane = (stats: Partial<RunStats> = {}, rest: Partial<LaneRun> = {}): LaneRun => ({
  stats: {
    provider: '', totalLatencyMs: 0, promptTokens: 0, completionTokens: 0,
    totalTokens: 0, totalCostUsd: 0, nodes: [], ...stats,
  },
  outputs: [],
  ...rest,
})

const providers = [
  { model: 'openai/gpt-6-luna', displayName: 'GPT-6 Luna', isLocked: false },
  { model: 'local/org/model', displayName: 'org/model', isLocked: false },
]
const graph = () => [node('p', 'prompt'), node('a', 'agent', { mode: 'mock' }), node('b', 'agent', { mode: 'mock' })]

const build = (over: Partial<Parameters<typeof buildCompareSave>[0]> = {}) => {
  const body = buildCompareSave({
    id: 'run-1', name: 'W', startedAt: 1000, nodes: graph(), edges: [], providers, lanes: [lane(), lane()], ...over,
  })
  // Whatever goes in, the API has to take what comes out
  expect(isCompareLanes(JSON.parse(JSON.stringify(body.compare.lanes)))).toBe(true)
  return body
}

describe('buildCompareSave', () => {
  it('times each lane without its pauses, and the run by its longest lane', () => {
    const body = build({ lanes: [lane({ totalLatencyMs: 3000, waitingMs: 500 }), lane({ totalLatencyMs: 2000, waitingMs: 0 })] })
    expect(body.compare.lanes.map((l) => l.latencyMs)).toEqual([2500, 2000])
    expect(body.started_at).toBe(1000)
    expect(body.finished_at).toBe(3500)
  })

  it('adds up the cost of the lanes', () => {
    const body = build({ lanes: [lane({ totalCostUsd: 0.02 }), lane({ totalCostUsd: 0.01 })] })
    expect(body.compare.lanes.map((l) => l.costUsd)).toEqual([0.02, 0.01])
    expect(body.total_cost).toBeCloseTo(0.03, 10)
    expect(body.status).toBe('completed')
  })

  it('describes each lane by its model, tokens and outputs', () => {
    const outputs = [{ nodeId: 'a', nodeName: 'a', nodeType: 'agent', output: 'hi' }]
    const body = build({ lanes: [lane({ promptTokens: 7, completionTokens: 3 }, { outputs }), lane()] })
    expect(body.compare.lanes[0]).toEqual({
      index: 0, model: 'openai/gpt-6-luna', displayName: 'GPT-6 Luna', status: 'completed', error: undefined,
      mode: 'mock', latencyMs: 0, promptTokens: 7, completionTokens: 3, costUsd: 0, agentCount: 2, preferred: false, outputs,
    })
    expect(body.compare.lanes[1]).toMatchObject({ index: 1, model: 'local/org/model', displayName: 'org/model', preferred: false })
  })

  it('marks a lane with a failed node, and the run, as an error', () => {
    const body = build({ lanes: [lane({ nodes: [nodeStats('p', 'completed'), nodeStats('a', 'error', 'rate limited'), nodeStats('b', 'error', 'later')] }), lane()] })
    expect(body.compare.lanes.map((l) => [l.status, l.error])).toEqual([['error', 'rate limited'], ['completed', undefined]])
    expect(body.status).toBe('error')
  })

  it('judges a node that ran more than once by its last pass', () => {
    const recovered = [nodeStats('a', 'error', 'first pass'), nodeStats('a', 'completed')]
    const body = build({ lanes: [lane({ nodes: recovered }), lane({ nodes: [...recovered, nodeStats('b', 'error', 'broken')] })] })
    expect(body.compare.lanes.map((l) => [l.status, l.error])).toEqual([['completed', undefined], ['error', 'broken']])
  })

  it('keeps the message of a lane whose run rejected', () => {
    const body = build({ lanes: [lane({}, { error: 'boom' }), lane()] })
    expect(body.compare.lanes[0]).toMatchObject({ status: 'error', error: 'boom', outputs: [] })
    expect(body.status).toBe('error')
  })

  it('counts every agent, whatever its mode', () => {
    const nodes = [...graph(), node('c', 'agent', { mode: 'live' })]
    expect(build({ nodes }).compare.lanes.map((l) => l.agentCount)).toEqual([3, 3])
  })

  const liveAgent = node('a', 'agent', { mode: 'live' })
  const mockAgent = node('b', 'agent', { mode: 'mock' })
  const judge = (judgeMode?: string) => node('r', 'router', { strategy: 'llm-judge', judgeMode })
  const loopJudge = (mode: string) => node('l', 'loop', { breakCondition: { type: 'llm-judge', mode } })

  it.each([
    ['mock', 'every agent is mock', graph()],
    ['mock', 'nothing calls a model', [node('p', 'prompt'), node('r', 'router', { strategy: 'keyword' })]],
    ['live', 'every agent is live', [node('p', 'prompt'), liveAgent]],
    ['live', 'live agents have a live judge', [liveAgent, judge('live'), loopJudge('live')]],
    ['part-mock', 'one agent is live and one mock', [liveAgent, mockAgent]],
    ['part-mock', 'mock agents have a live router judge', [mockAgent, judge('live')]],
    ['part-mock', 'mock agents have a judge saved without a mode', [mockAgent, judge()]],
    ['part-mock', 'mock agents have a live loop judge', [mockAgent, loopJudge('live')]],
    ['part-mock', 'a live agent has a mock judge', [liveAgent, judge('mock')]],
  ])('is %s when %s', (mode, _why, nodes) => {
    expect(build({ nodes }).compare.lanes.map((l) => l.mode)).toEqual([mode, mode])
  })

  it('stores the workflow without what a run left on it', () => {
    const nodes = [node('p', 'prompt', { text: 'hi', executionState: 'completed' }), node('a', 'agent', { executionState: 'error', executionError: 'x' })]
    const edges = [{ id: 'e', source: 'p', target: 'a', animated: true, style: { stroke: 'red' } }] as Edge[]
    const body = build({ nodes, edges })
    expect(body.workflow).toEqual({
      nodes: [node('p', 'prompt', { text: 'hi' }), node('a', 'agent')],
      edges: [{ id: 'e', source: 'p', target: 'a' }],
    })
    expect(body).toMatchObject({ id: 'run-1', name: 'W', node_count: 2, outputs: [] })
  })

  it('puts on each lane the scores its own run gave', () => {
    const score = { nodeId: 's', nodeName: 'Check', mode: 'rules' as const, scale: 'pass-fail' as const, value: 1, passed: true, reason: 'All 1 rules passed' }
    const failed = { ...score, value: 0, passed: false, reason: 'Does not contain "refund"' }
    const scored = (given: typeof score) => lane({ nodes: [{ ...nodeStats('s', 'completed'), score: given }] })
    const { compare } = build({ lanes: [scored(score), scored(failed)] })
    expect(compare.lanes.map((l) => l.scores)).toEqual([[score], [failed]])
  })

  it('gives a lane with no score no scores', () => {
    expect(build().compare.lanes[0]).not.toHaveProperty('scores')
  })

  it('puts on each lane the version it ran', () => {
    const version = (number: number, prompt: string) => ({ agentId: 'a', agentName: 'a', number, versionId: `id${number}`, edited: false, prompt })
    const versions = [version(1, 'three points'), { ...version(2, 'five points'), versionId: undefined, edited: true, systemPrompt: 'Be brief.' }]
    const { compare } = build({ versions })
    expect(compare.lanes.map((l) => l.version)).toEqual(versions)
  })

  it('gives a model lane no version', () => {
    expect(build().compare.lanes[0]).not.toHaveProperty('version')
  })
})
