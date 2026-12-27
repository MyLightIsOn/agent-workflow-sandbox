import { afterEach, describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import { runParallel, type ExecutionEngine } from '@/lib/execution/parallel-runner'
import { ExecutionEventEmitter } from '@/lib/execution/events'
import { MemoryManager, globalMemoryInstance } from '@/lib/execution/memory-manager'
import { setMockPacing } from '@/lib/execution/mock-pacing'

const node = (id: string, type: string, data: object = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data: { name: id, ...data } }) as TypedNode
const agent = (id: string) => node(id, 'agent', { model: 'openai/gpt-6-luna', prompt: 'go', mode: 'mock' })
const edge = (source: string, target: string, sourceHandle?: string) =>
  ({ id: `${source}-${target}`, source, target, sourceHandle }) as Edge

async function run(nodes: TypedNode[], edges: Edge[], extra: Partial<ExecutionEngine> = {}) {
  const emitter = new ExecutionEventEmitter()
  const started: string[] = []
  const outputs: Record<string, string> = {}
  let reviews = 0
  emitter.on('node:start', (e) => started.push(e.nodeId))
  emitter.on('node:complete', (e) => { outputs[e.nodeId] = e.output })
  emitter.on('review:request', () => { reviews++ })
  const result = await runParallel(nodes, edges, {
    emitter, control: { current: 'running' }, errorRecovery: { current: null }, errorPolicy: 'skip', ...extra,
  })
  return { ...result, started, outputs, reviews }
}

describe('reviewPolicy: hold', () => {
  const nodes = [node('p', 'prompt', { text: 'hi' }), node('review', 'human-review'), agent('agent'), agent('a'), agent('b')]
  const edges = [edge('p', 'review'), edge('review', 'agent'), edge('p', 'a'), edge('a', 'b')]

  it('ends the run before the wave that holds the review', async () => {
    const r = await run(nodes, edges, { reviewPolicy: 'hold' })
    expect(r.heldAt).toBe('review')
    expect(r.started).toEqual(['p'])
    expect(r.reviews).toBe(0)
  })

  it('does not hold when a router takes another branch', async () => {
    const router = node('router', 'router', {
      strategy: 'keyword', defaultRoute: 'safe',
      routes: [{ id: 'risky', label: 'Risky', condition: { keywords: ['refund'], matchMode: 'any' } }],
    })
    const r = await run(
      [node('p', 'prompt', { text: 'hello' }), router, node('review', 'human-review'), agent('other')],
      [edge('p', 'router'), edge('router', 'review', 'risky'), edge('router', 'other', 'default')],
      { reviewPolicy: 'hold' },
    )
    expect(r.heldAt).toBeUndefined()
    expect(r.started).toContain('other')
    expect(r.started).not.toContain('review')
  })

  it('still auto-approves without the policy', async () => {
    const r = await run(nodes, edges)
    expect(r.heldAt).toBeUndefined()
    expect(r.started).toContain('agent')
  })
})

describe('globalMemory', () => {
  it('keeps one run\'s global writes from another', async () => {
    globalMemoryInstance.clear()
    const write = [node('p', 'prompt', { text: 'secret' }), node('k', 'memory', { scope: 'global', mode: 'write', keys: [] })]
    const read = [node('r', 'memory', { scope: 'global', mode: 'read', keys: ['k'] })]

    await run(write, [edge('p', 'k')], { globalMemory: new MemoryManager('global') })
    const second = await run(read, [], { globalMemory: new MemoryManager('global') })

    expect(second.outputs.r).toBe('')
    expect(globalMemoryInstance.getAll()).toEqual({})
  })
})

describe('unpaced', () => {
  afterEach(() => setMockPacing({ thinkMs: 0, nodeMs: 0 }))

  it('skips the watch-it-happen waits', async () => {
    setMockPacing({ thinkMs: 60_000, nodeMs: 60_000 })
    const r = await run([node('p', 'prompt', { text: 'x' }), agent('a')], [edge('p', 'a')], { unpaced: true })
    expect(r.started).toEqual(['p', 'a'])
  })
})
