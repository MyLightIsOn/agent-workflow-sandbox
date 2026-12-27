import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import '@/lib/providers'
import { getProvider } from '@/lib/providers/registry'
import { estimateBatch, formatEstimate, projectCost } from '@/lib/batch/estimate'
import { emptyRow } from '@/lib/batch/run-row'
import { JUDGE_MAX_TOKENS } from '@/lib/execution/judge'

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

describe('formatEstimate', () => {
  it.each([
    [0, '$0.0000'],
    [0.000004, '<$0.0001'],
    [0.00009, '<$0.0001'],
    [0.0001, '$0.0001'],
    [1.5, '$1.5000'],
  ])('writes %f as %s', (usd, text) => {
    expect(formatEstimate(usd)).toBe(text)
  })
})
