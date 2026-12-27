import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import { initialWorkflowState, useWorkflowStore } from '@/lib/store/workflow-store'
import { useBatchStore } from '@/lib/store/batch-store'
import { registerNodeExecutor } from '@/lib/execution/node-executor'
import '@/lib/execution/executors/index'

let release: () => void = () => {}
let waiting = 0
const gated = () => vi.waitFor(() => expect(waiting).toBeGreaterThan(0))
registerNodeExecutor({
  type: 'test-gate',
  async execute({ inputs }) {
    if (inputs[0] === 'wait') {
      await new Promise<void>((resolve) => { release = resolve; waiting++ })
      waiting--
    }
    if (inputs[0] === 'fail') throw new Error('nope')
    return { output: inputs.join() }
  },
})

const node = (id: string, type: string, data: object = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } }) as TypedNode
const edge = (source: string, target: string, sourceHandle?: string) =>
  ({ id: `${source}-${target}`, source, target, sourceHandle }) as Edge

const workflow = () => ({
  nodes: [node('Q', 'prompt'), node('gate', 'test-gate'), node('answer', 'result')],
  edges: [edge('Q', 'gate'), edge('gate', 'answer')],
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are whatever was sent
let requests: Array<{ method: string; url: string; body: any }> = []
const load = (...cells: string[]) =>
  useBatchStore.getState().setDataset({ columns: ['Q'], rows: cells.map((c) => [c]) })
const batch = () => useBatchStore.getState()

beforeEach(async () => {
  batch().stop()
  release()
  await vi.waitFor(() => expect(batch().status).toBe('idle'))
  vi.unstubAllEnvs()
  requests = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    requests.push({ method: init.method!, url, body: JSON.parse(init.body as string) })
    return new Response('{}')
  }))
  useWorkflowStore.setState({ ...initialWorkflowState, ...workflow(), workflowName: 'W' })
  useBatchStore.setState({ dataset: null, rows: [], resultColumns: [], saveError: null, concurrency: 3 })
})

describe('batch store', () => {
  it('saves the batch, each row, then how it ended', async () => {
    load('ok', 'fail')
    await batch().start()

    expect(batch().rows.map((r) => r.status)).toEqual(['done', 'error'])
    const id = requests[0].body.id
    expect(requests[0]).toMatchObject({
      method: 'POST', url: '/api/runs',
      body: { name: 'W', status: 'cancelled', outputs: [], batch: { columns: ['Q'], resultColumns: [{ nodeId: 'answer', name: 'answer' }] } },
    })
    expect(requests.slice(1, 3).map((r) => r.url)).toEqual([`/api/runs/${id}/rows`, `/api/runs/${id}/rows`])
    expect(requests[3]).toMatchObject({ method: 'PATCH', url: `/api/runs/${id}`, body: { status: 'error', total_cost: 0 } })
    expect(useWorkflowStore.getState().batchActive).toBe(false)
  })

  it('does not count a row that needs review as an error', async () => {
    useWorkflowStore.setState({
      nodes: [node('Q', 'prompt'), node('review', 'human-review'), node('answer', 'result')],
      edges: [edge('Q', 'review'), edge('review', 'answer')],
    })
    load('draft')
    await batch().start()
    expect(batch().rows[0].status).toBe('needs-review')
    expect(requests.at(-1)!.body.status).toBe('completed')
  })

  it('carries on when saving fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
    load('a', 'b')
    await batch().start()
    expect(batch().rows.map((r) => r.status)).toEqual(['done', 'done'])
    expect(batch().saveError).toContain('offline')
  })

  it('reports a server that refuses the save', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    load('a')
    await batch().start()
    expect(batch().saveError).toContain('500')
  })

  it('stops: the batch is saved as cancelled', async () => {
    batch().setConcurrency(1)
    load('wait', 'b')
    const running = batch().start()
    await gated()
    batch().stop()
    release()
    await running
    expect(batch().rows.map((r) => r.status)).toEqual(['cancelled', 'not-run'])
    expect(requests.at(-1)!.body.status).toBe('cancelled')
  })

  it('is stopped and cleared when the workflow is swapped', async () => {
    load('wait')
    const running = batch().start()
    await gated()
    useWorkflowStore.getState().replaceWorkflow({ nodes: [], edges: [] })
    expect(batch()).toMatchObject({ status: 'idle', rows: [] })
    expect(useWorkflowStore.getState().batchActive).toBe(false)
    release()
    await running
    expect(batch().rows).toEqual([])
    expect(requests.at(-1)).toMatchObject({ method: 'PATCH', body: { status: 'cancelled' } })
  })

  it('keeps Run from starting while it runs', async () => {
    load('wait')
    const running = batch().start()
    await gated()
    await useWorkflowStore.getState().run()
    expect(useWorkflowStore.getState().executionStatus).toBe('idle')
    release()
    await running
  })

  it('does not start during a run', async () => {
    useWorkflowStore.setState({ executionStatus: 'running' })
    load('a')
    await batch().start()
    expect(requests).toEqual([])
  })

  it('does not start with a column that matches nothing', async () => {
    batch().setDataset({ columns: ['nobody'], rows: [['a']] })
    await batch().start()
    expect(requests).toEqual([])
  })

  it('does not start live without a key', async () => {
    useWorkflowStore.setState({
      nodes: [node('Q', 'prompt'), node('agent', 'agent', { mode: 'live', model: 'openai/gpt-6-luna' }), node('answer', 'result')],
    })
    load('a')
    await batch().start()
    expect(requests).toEqual([])
  })

  it('does nothing in the demo', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1')
    load('a')
    await batch().start()
    expect(requests).toEqual([])
    expect(batch().rows).toEqual([])
  })

  it('runs the workflow as it was at the start', async () => {
    useWorkflowStore.setState({
      nodes: [node('Q', 'prompt'), node('gate', 'test-gate'), node('agent', 'agent', { mode: 'mock', model: 'openai/gpt-6-luna', mockResponses: ['before'] }), node('answer', 'result')],
      edges: [edge('Q', 'gate'), edge('gate', 'agent'), edge('agent', 'answer')],
    })
    batch().setConcurrency(1)
    load('wait', 'b')
    const running = batch().start()
    await gated()
    useWorkflowStore.getState().updateNodeData('agent', { mockResponses: ['after'] } as never)
    release()
    await running
    expect(batch().rows[1].results.answer).toBe('before')
  })
})
