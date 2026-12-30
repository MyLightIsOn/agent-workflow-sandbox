import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import { runBatch } from '@/lib/batch/batch-runner'
import { matchColumns } from '@/lib/batch/columns'
import type { Dataset, RowResult } from '@/lib/batch/types'
import { defaultScoreData } from '@/lib/score/defaults'
import { registerProvider } from '@/lib/providers/registry'
import type { ModelProvider } from '@/lib/providers/base'

const boom = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/execution/parallel-runner', async (original) => {
  const real = await original<typeof import('@/lib/execution/parallel-runner')>()
  return {
    ...real,
    runParallel: (...args: Parameters<typeof real.runParallel>) =>
      boom.on ? Promise.reject(new Error('runner exploded')) : real.runParallel(...args),
  }
})

let inFlight = 0
let peak = 0
const fake: ModelProvider = {
  name: 'batchfake',
  models: [],
  supportsStreaming: false,
  requiresApiKey: false,
  async complete({ messages, model }) {
    peak = Math.max(peak, ++inFlight)
    await new Promise((r) => setTimeout(r, 10))
    inFlight--
    const text = messages.map((m) => m.content).join(' ')
    if (text.includes('limit-me')) throw new Error('429 rate limit')
    return { content: `reply: ${text}`, model, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } }
  },
  stream() { throw new Error('not used') },
  async validateApiKey() { return true },
  calculateCost: () => 0.5,
}
registerProvider(fake)

const node = (id: string, type: string, data: object = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } }) as TypedNode
const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target }) as Edge
const agent = (mode: 'mock' | 'live') =>
  node('agent', 'agent', { model: 'batchfake/m', prompt: '{{input}}', mode, mockResponses: ['scripted'] })

function batch(nodes: TypedNode[], edges: Edge[], cells: string[], extra: { concurrency?: number; signal?: AbortSignal; onRow?: (r: RowResult) => void } = {}) {
  const dataset: Dataset = { columns: ['Q'], rows: cells.map((c) => [c]) }
  return runBatch({
    nodes, edges, dataset, mapping: matchColumns(dataset.columns, nodes).mapping,
    concurrency: 3, signal: new AbortController().signal, onRow: () => {}, ...extra,
  })
}

const chain = (mode: 'mock' | 'live') => ({
  nodes: [node('Q', 'prompt', { text: 'canvas' }), agent(mode), node('answer', 'result')],
  edges: [edge('Q', 'agent'), edge('agent', 'answer')],
})

beforeEach(() => { inFlight = 0; peak = 0; boom.on = false })

describe('runBatch', () => {
  it('gives each row its own input and result, in row order', async () => {
    const { nodes, edges } = chain('live')
    const rows = await batch(nodes, edges, ['one', 'two', 'three'])

    expect(rows.map((r) => r.status)).toEqual(['done', 'done', 'done'])
    expect(rows.map((r) => r.results.answer)).toEqual(['reply: one', 'reply: two', 'reply: three'])
    expect(rows[0]).toMatchObject({ index: 0, inputs: ['one'], promptTokens: 10, completionTokens: 5, costUsd: 0.5 })
    expect(rows[0].outputs.map((o) => o.nodeId)).toEqual(['Q', 'agent', 'answer'])
    expect(rows[0].outputs[2].output).toBe('reply: one')
    expect((nodes[0].data as { text: string }).text).toBe('canvas')
  })

  it('works in mock mode', async () => {
    const { nodes, edges } = chain('mock')
    const rows = await batch(nodes, edges, ['one'])
    expect(rows[0].results.answer).toBe('scripted')
  })

  it('marks a row that reaches Human Review, keeping what led to it', async () => {
    const rows = await batch(
      [node('Q', 'prompt'), node('review', 'human-review'), node('answer', 'result')],
      [edge('Q', 'review'), edge('review', 'answer')],
      ['draft'],
    )
    expect(rows[0]).toMatchObject({ status: 'needs-review', results: {} })
    expect(rows[0].outputs).toEqual([{ nodeId: 'Q', nodeName: 'Q', output: 'draft' }])
  })

  it('fails only the row whose call failed', async () => {
    const { nodes, edges } = chain('live')
    const rows = await batch(nodes, edges, ['fine', 'limit-me', 'also fine'])
    expect(rows.map((r) => r.status)).toEqual(['done', 'error', 'done'])
    expect(rows[1].error).toContain('429 rate limit')
  })

  it('never runs more rows at once than asked', async () => {
    const { nodes, edges } = chain('live')
    await batch(nodes, edges, ['a', 'b', 'c', 'd', 'e'], { concurrency: 2 })
    expect(peak).toBe(2)
  })

  it('stops: keeps finished rows, cancels those in flight, starts no more', async () => {
    const { nodes, edges } = chain('live')
    const stop = new AbortController()
    const rows = await batch(nodes, edges, ['a', 'b', 'c', 'd'], {
      concurrency: 2,
      signal: stop.signal,
      // Row 0 finishes first, while row 1 has just finished or is in flight and row 2 is starting
      onRow: (r) => { if (r.index === 0 && r.status === 'done') stop.abort() },
    })
    expect(rows[0].status).toBe('done')
    expect(rows[3].status).toBe('not-run')
    expect(rows.every((r) => ['done', 'cancelled', 'not-run'].includes(r.status))).toBe(true)
  })

  it('reports each row as running and then finished', async () => {
    const { nodes, edges } = chain('mock')
    const seen: string[] = []
    await batch(nodes, edges, ['a'], { onRow: (r) => seen.push(r.status) })
    expect(seen).toEqual(['running', 'done'])
  })

  it('turns an unexpected runner failure into a row error', async () => {
    boom.on = true
    const { nodes, edges } = chain('mock')
    const rows = await batch(nodes, edges, ['a'])
    expect(rows[0]).toMatchObject({ status: 'error', error: 'runner exploded' })
  })

  describe('with a Score node', () => {
    const scored = (score: object) => ({
      nodes: [node('Q', 'prompt', { text: 'canvas' }), node('check', 'score', { ...defaultScoreData('batchfake/m'), name: 'Check', ...score }), node('answer', 'result')],
      edges: [edge('Q', 'check'), edge('check', 'answer')],
    })
    const mentionsRefund = { mode: 'rules', rules: [{ id: '1', type: 'contains', text: 'refund' }] }

    it('gives each row the score of its own text', async () => {
      const { nodes, edges } = scored(mentionsRefund)
      const rows = await batch(nodes, edges, ['a refund please', 'hello'])

      expect(rows.map((r) => r.status)).toEqual(['done', 'done'])
      expect(rows.map((r) => r.scores?.map((s) => [s.nodeId, s.nodeName, s.passed]))).toEqual([
        [['check', 'Check', true]],
        [['check', 'Check', false]],
      ])
      // A measurement: the text goes on unchanged
      expect(rows.map((r) => r.results.answer)).toEqual(['a refund please', 'hello'])
    })

    it('leaves a row whose judge gave no score done, with its output and no score', async () => {
      const judge = { ...defaultScoreData('batchfake/m').judge, rubric: 'Is it polite?', mode: 'live' }
      const { nodes, edges } = scored({ mode: 'judge', judge })
      const rows = await batch(nodes, edges, ['limit-me'])

      expect(rows[0].status).toBe('done')
      expect(rows[0].results.answer).toBe('limit-me')
      expect(rows[0]).not.toHaveProperty('scores')
    })

    it('gives a row of a workflow without one no scores', async () => {
      const { nodes, edges } = chain('mock')
      expect((await batch(nodes, edges, ['one']))[0]).not.toHaveProperty('scores')
    })
  })
})
