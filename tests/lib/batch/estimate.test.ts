import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import '@/lib/providers'
import { getProvider } from '@/lib/providers/registry'
import { costSummary, estimateBatch, projectCost } from '@/lib/batch/estimate'
import { emptyRow } from '@/lib/batch/run-row'
import { JUDGE_MAX_TOKENS } from '@/lib/execution/judge'
import { SCORE_JUDGE_MAX_TOKENS } from '@/lib/score/judge'

const MODEL = 'anthropic/claude-haiku-5-5'
const price = (input: number, output: number) =>
  getProvider('anthropic')!.calculateCost('claude-haiku-5-5', { inputTokens: input, outputTokens: output, totalTokens: input + output })

const node = (id: string, type: string, data: object = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } }) as TypedNode
const edge = (source: string, target: string, sourceHandle?: string) =>
  ({ id: `${source}-${target}`, source, target, sourceHandle }) as Edge
const agent = (id: string, data: object = {}) =>
  node(id, 'agent', { mode: 'live', model: MODEL, prompt: '', maxTokens: 100, ...data })
const q = node('Q', 'prompt', { text: 'canvas' })

const mapping = [{ column: 'Q', index: 0, nodeId: 'Q' }]
const dataset = { columns: ['Q'], rows: [['x'.repeat(400)], ['y'.repeat(400)]] }
const estimate = (nodes: TypedNode[], edges: Edge[]) => estimateBatch(nodes, edges, dataset, mapping)

describe('estimateBatch', () => {
  it('prices the row text in and max tokens out, per row', () => {
    const r = estimate([q, agent('a')], [edge('Q', 'a')])
    expect(r.usd).toBeCloseTo(2 * price(100, 100), 12)
    expect(r).toMatchObject({ unpriced: [], uncountedTools: false })
  })

  it('counts an upstream model\'s output as downstream input', () => {
    const r = estimate([q, agent('a'), agent('b')], [edge('Q', 'a'), edge('a', 'b')])
    expect(r.usd).toBeCloseTo(2 * (price(100, 100) + price(100, 100)), 12)
  })

  // 4096 is what Anthropic is allowed to write when an agent sets no limit
  it('counts the prompt and system prompt, and assumes 4096 tokens out when unset', () => {
    const r = estimate([q, agent('a', { prompt: 'p'.repeat(40), systemPrompt: 's'.repeat(40), maxTokens: undefined })], [edge('Q', 'a')])
    expect(r.usd).toBeCloseTo(2 * price(120, 4096), 12)
    expect(r.assumedOutput).toBe(true)
  })

  it('says nothing was assumed when every live agent sets a limit', () => {
    expect(estimate([q, agent('a'), agent('m', { mode: 'mock', maxTokens: undefined })], [edge('Q', 'a')]).assumedOutput).toBe(false)
  })

  it('costs nothing in mock mode', () => {
    expect(estimate([q, agent('a', { mode: 'mock' })], [edge('Q', 'a')]).usd).toBe(0)
  })

  it('names a model with no known price and adds nothing for it', () => {
    const r = estimate([q, agent('a', { model: 'anthropic/unlisted' })], [edge('Q', 'a')])
    expect(r).toMatchObject({ usd: 0, unpriced: ['anthropic/unlisted'] })
  })

  it('multiplies a loop body by the iteration limit', () => {
    const loop = node('loop', 'loop', { maxIterations: 3 })
    const r = estimate([q, loop, agent('a')], [edge('Q', 'loop'), edge('loop', 'a', 'continue'), edge('a', 'loop')])
    expect(r.usd).toBeCloseTo(2 * 3 * price(100, 100), 12)
  })

  it('counts an LLM judge once per judged route', () => {
    const route = (id: string) => ({ id, label: id, condition: { type: 'llm-judge', judgePrompt: '' } })
    const router = node('router', 'router', { strategy: 'llm-judge', judgeModel: MODEL, judgeMode: 'live', routes: [route('x'), route('y')] })
    const r = estimate([q, router], [edge('Q', 'router')])
    expect(r.usd).toBeCloseTo(2 * 2 * price(100, JUDGE_MAX_TOKENS), 12)
  })

  it('counts a live Score judge once per row, and no other Score node', () => {
    const score = (data: object) => node('score', 'score', { mode: 'judge', rules: [], judge: { model: MODEL, rubric: '', scale: '1-5', passMark: 3, mode: 'live' }, ...data })
    const edges = [edge('Q', 'score')]
    expect(estimate([q, score({})], edges).usd).toBeCloseTo(2 * price(100, SCORE_JUDGE_MAX_TOKENS), 12)
    expect(estimate([q, score({ judge: { model: MODEL, rubric: '', scale: '1-5', passMark: 3, mode: 'mock' } })], edges).usd).toBe(0)
    expect(estimate([q, score({ judge: { model: MODEL, rubric: '', scale: '1-5', passMark: 3 } })], edges).usd).toBe(0)
    expect(estimate([q, score({ mode: 'rules' })], edges).usd).toBe(0)
  })

  it('says when tool output is not counted', () => {
    expect(estimate([q, node('t', 'tool', { kind: 'http' })], [edge('Q', 't')]).uncountedTools).toBe(true)
  })
})

describe('projectCost', () => {
  it('scales the mean cost of finished rows to the whole batch', () => {
    const rows = [
      { ...emptyRow(0, [], 'done'), costUsd: 1 },
      { ...emptyRow(1, [], 'error'), costUsd: 3 },
      { ...emptyRow(2, [], 'running'), costUsd: 0 },
    ]
    expect(projectCost(rows, 10)).toBe(20)
    expect(projectCost([emptyRow(0, [], 'not-run')], 10)).toBeNull()
  })
})

describe('costSummary', () => {
  const row = (index: number, status: 'done' | 'not-run' | 'running' | 'cancelled', costUsd = 0) =>
    ({ ...emptyRow(index, [], status), costUsd })

  it('projects over all rows while the batch runs', () => {
    expect(costSummary([row(0, 'done', 0.25), row(1, 'running')], true)).toEqual({ label: 'Projected total', usd: 0.5 })
  })

  it('is what was spent once it ends, finished or stopped', () => {
    expect(costSummary([row(0, 'done', 0.25), row(1, 'cancelled', 0.1), row(2, 'not-run')], false))
      .toEqual({ label: 'Total', usd: 0.35 })
  })

  it('is left out when nothing has cost anything', () => {
    expect(costSummary([row(0, 'done')], false)).toBeNull()
    expect(costSummary([row(0, 'running')], true)).toBeNull()
  })
})
