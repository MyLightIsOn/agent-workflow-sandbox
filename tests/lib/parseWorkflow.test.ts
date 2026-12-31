import { describe, it, expect } from 'vitest'
import { parseWorkflowJSON, stripRunState, withRunStateFrom, workflowFileName } from '@/lib/parseWorkflow'
import { serializeWorkflow } from '@/lib/exportJSON'
import { importJSON } from '@/lib/importJSON'
import type { TypedNode } from '@/types'

const validWorkflow = {
  nodes: [{ id: 'n1', type: 'prompt', position: { x: 0, y: 0 }, data: { text: 'hello' } }],
  edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
}

describe('parseWorkflowJSON', () => {
  it('parses a valid workflow JSON string', () => {
    const result = parseWorkflowJSON(JSON.stringify(validWorkflow))
    expect(result).not.toBeNull()
    expect(result!.nodes).toHaveLength(1)
    expect(result!.edges).toHaveLength(1)
  })

  it('returns null for invalid JSON', () => {
    expect(parseWorkflowJSON('not json {')).toBeNull()
  })

  it('returns null for non-object JSON', () => {
    expect(parseWorkflowJSON('"just a string"')).toBeNull()
  })

  it('returns empty arrays for missing nodes/edges fields', () => {
    const result = parseWorkflowJSON('{}')
    expect(result).not.toBeNull()
    expect(result!.nodes).toEqual([])
    expect(result!.edges).toEqual([])
  })

  it('adds markerEnd to edges', () => {
    const result = parseWorkflowJSON(JSON.stringify(validWorkflow))
    expect(result!.edges[0].markerEnd).toBeDefined()
  })

  it('round-trips a workflow without data loss', () => {
    const json = JSON.stringify(validWorkflow)
    const result = parseWorkflowJSON(json)
    expect(result!.nodes[0].id).toBe('n1')
    expect(result!.nodes[0].data).toEqual({ text: 'hello' })
  })
})

describe('export / import round trip', () => {
  const ranWorkflow = {
    nodes: [
      { id: 'r', type: 'router', position: { x: 1, y: 2 }, selected: true, data: { name: 'R', routes: [], executedRoute: 'route-a', executionState: 'completed' } },
      { id: 'l', type: 'loop', position: { x: 0, y: 0 }, data: { name: 'L', maxIterations: 3, currentIteration: 3, executedExit: true, executionState: 'error', executionError: 'boom' } },
      { id: 't', type: 'tool', position: { x: 0, y: 0 }, data: { name: 'T', kind: 'http', lastResult: 'big payload' } },
      { id: 'o', type: 'result', position: { x: 0, y: 0 }, data: { name: 'O', preview: 'old output' } },
    ] as unknown as TypedNode[],
    edges: [{ id: 'e', source: 'r', target: 'l', sourceHandle: 'route-a', style: { stroke: '#22c55e' }, animated: true }],
  }

  it('export leaves out everything the last run wrote', () => {
    const exported = JSON.parse(serializeWorkflow({ ...ranWorkflow, name: 'My Flow' }))
    expect(exported.name).toBe('My Flow')
    expect(exported.nodes[0]).toEqual({ id: 'r', type: 'router', position: { x: 1, y: 2 }, data: { name: 'R', routes: [] } })
    expect(exported.nodes[1].data).toEqual({ name: 'L', maxIterations: 3, currentIteration: 0 })
    expect(exported.nodes[2].data).toEqual({ name: 'T', kind: 'http' })
    expect(exported.nodes[3].data.preview).toBe('')
    expect(exported.edges[0]).toEqual({ id: 'e', source: 'r', target: 'l', sourceHandle: 'route-a' })
  })

  it('does not modify the workflow it is given', () => {
    stripRunState(ranWorkflow)
    expect((ranWorkflow.nodes[0].data as { executedRoute?: string }).executedRoute).toBe('route-a')
  })

  it('removes the chunks a chunker produced in its last run', () => {
    const chunker = {
      id: 'c', type: 'chunker', position: { x: 0, y: 0 },
      data: { name: 'Chunker', strategy: 'fixed', chunkSize: 500, overlap: 50, chunks: ['one', 'two'] },
    } as unknown as TypedNode
    const { nodes } = stripRunState({ nodes: [chunker], edges: [] })
    expect(nodes[0].data).not.toHaveProperty('chunks')
    expect((nodes[0].data as { chunkSize: number }).chunkSize).toBe(500)
  })

  it('removes the last score of a Score node and keeps its settings', () => {
    const score = {
      id: 's', type: 'score', position: { x: 0, y: 0 },
      data: {
        name: 'Tone', mode: 'rules', rules: [{ id: 'r', type: 'json' }],
        judge: { model: 'openai/gpt-6-luna', rubric: 'Clear?', scale: '1-5', passMark: 3, mode: 'mock' },
        lastScore: { nodeId: 's', nodeName: 'Tone', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'The rule passed' },
        scoreError: 'old error',
      },
    } as unknown as TypedNode
    const { nodes } = stripRunState({ nodes: [score], edges: [] })
    expect(nodes[0].data).not.toHaveProperty('lastScore')
    expect(nodes[0].data).not.toHaveProperty('scoreError')
    expect(nodes[0].data).toMatchObject({ rules: [{ id: 'r', type: 'json' }], judge: { rubric: 'Clear?' } })
  })

  it('removes the size React Flow measured for a node', () => {
    const measured = { id: 'n', type: 'prompt', position: { x: 0, y: 0 }, data: {}, measured: { width: 80, height: 40 } } as unknown as TypedNode
    expect(stripRunState({ nodes: [measured], edges: [] }).nodes[0]).not.toHaveProperty('measured')
  })

  it('importJSON names a workflow after its file when the file carries no name', async () => {
    const unnamed = await importJSON(new File([serializeWorkflow(ranWorkflow)], 'Weekly digest.json'))
    expect(unnamed.ok && unnamed.workflow.name).toBe('Weekly digest')

    const named = await importJSON(new File([serializeWorkflow({ ...ranWorkflow, name: 'My Flow' })], 'other.json'))
    expect(named.ok && named.workflow.name).toBe('My Flow')

    const bare = await importJSON(new File([serializeWorkflow(ranWorkflow)], '.json'))
    expect(bare.ok && bare.workflow.name).toBe('Untitled')
  })

  it('import resets run state in files exported by older versions', () => {
    const result = parseWorkflowJSON(JSON.stringify(ranWorkflow))!
    expect(result.nodes.every(n => (n.data as { executionState?: string }).executionState === undefined)).toBe(true)
    expect(result.edges[0].animated).toBeUndefined()
    expect(result.edges[0].markerEnd).toBeDefined()
  })

  it('import restores the workflow name', () => {
    expect(parseWorkflowJSON(serializeWorkflow({ ...ranWorkflow, name: 'My Flow' }))!.name).toBe('My Flow')
  })

  it('drops entries that are not nodes or edges, and rejects a non-array "nodes"', () => {
    const result = parseWorkflowJSON(JSON.stringify({ nodes: [null, 'x', { id: 'a', type: 'prompt' }], edges: [{ source: 'a' }, 7] }))!
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].position).toEqual({ x: 0, y: 0 })
    expect(result.edges).toEqual([])
    expect(parseWorkflowJSON('{"nodes": "nope"}')).toBeNull()
    expect(parseWorkflowJSON('[]')).toBeNull()
  })

  it('names the exported file after the workflow', () => {
    expect(workflowFileName('RAG Pipeline (v2)')).toBe('rag-pipeline-v2.json')
    expect(workflowFileName('Untitled')).toBe('workflow.json')
    expect(workflowFileName('  ')).toBe('workflow.json')
    expect(workflowFileName(undefined)).toBe('workflow.json')
  })

  it('importJSON reports bad files instead of throwing or alerting', async () => {
    const bad = await importJSON(new File(['not json'], 'broken.json'))
    expect(bad).toMatchObject({ ok: false, fileName: 'broken.json' })

    const empty = await importJSON(new File(['{}'], 'empty.json'))
    expect(empty.ok).toBe(false)

    const good = await importJSON(new File([serializeWorkflow(ranWorkflow)], 'flow.json'))
    expect(good.ok && good.workflow.nodes).toHaveLength(4)
  })
})

describe('withRunStateFrom', () => {
  const n = (id: string, type: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    ({ id, type, position: { x: 0, y: 0 }, data, ...extra } as unknown as TypedNode)
  const dataOf = (node: TypedNode) => node.data as Record<string, unknown>

  it('keeps the current run state of a node that is in both', () => {
    const snapshot = { nodes: [n('a', 'prompt', { text: 'old' })], edges: [] }
    const current = { nodes: [n('a', 'prompt', { text: 'new', executionState: 'completed', executionError: 'e' })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, current)
    expect(dataOf(nodes[0])).toEqual({ text: 'old', executionState: 'completed', executionError: 'e' })
  })

  it('keeps a loop counter and a result preview', () => {
    const snapshot = { nodes: [n('l', 'loop', { maxIterations: 3 }), n('r', 'result', { name: 'R' })], edges: [] }
    const current = { nodes: [n('l', 'loop', { maxIterations: 5, currentIteration: 2 }), n('r', 'result', { name: 'R', preview: 'done' })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, current)
    expect(dataOf(nodes[0])).toMatchObject({ maxIterations: 3, currentIteration: 2 })
    expect(dataOf(nodes[1])).toMatchObject({ preview: 'done' })
  })

  it('keeps selected and measured from the current node', () => {
    const snapshot = { nodes: [n('a', 'prompt', { text: 'old' })], edges: [] }
    const measured = { width: 10, height: 20 }
    const current = { nodes: [n('a', 'prompt', { text: 'new' }, { selected: true, measured })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, current)
    expect(nodes[0]).toMatchObject({ selected: true, measured })
  })

  it('drops selected, dragging and run state the snapshot itself carried', () => {
    const snapshot = { nodes: [n('a', 'prompt', { text: 'old', executionState: 'error' }, { selected: true, dragging: true })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, { nodes: [], edges: [] })
    expect(nodes[0]).not.toHaveProperty('selected')
    expect(nodes[0]).not.toHaveProperty('dragging')
    expect(dataOf(nodes[0])).toEqual({ text: 'old' })
  })

  it('does not bring back run state the current node no longer has', () => {
    const snapshot = { nodes: [n('a', 'prompt', { text: 'old', executionState: 'error' }, { selected: true })], edges: [] }
    const current = { nodes: [n('a', 'prompt', { text: 'new' })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, current)
    expect(nodes[0]).not.toHaveProperty('selected')
    expect(dataOf(nodes[0])).toEqual({ text: 'old' })
  })

  it('keeps style and animated of an edge that is in both', () => {
    const snapshot = { nodes: [], edges: [{ id: 'e', source: 'a', target: 'b' }] }
    const current = { nodes: [], edges: [{ id: 'e', source: 'a', target: 'b', style: { stroke: 'green' }, animated: true }] }
    expect(withRunStateFrom(snapshot, current).edges[0]).toEqual(current.edges[0])
  })

  it('returns snapshot edges that are not in current as they were saved, stripped', () => {
    const snapshot = { nodes: [], edges: [{ id: 'e', source: 'a', target: 'b', animated: true, selected: true }] }
    expect(withRunStateFrom(snapshot, { nodes: [], edges: [] }).edges[0]).toEqual({ id: 'e', source: 'a', target: 'b' })
  })
})

describe('what Memory and Human Review nodes write as they run', () => {
  const n = (id: string, type: string, data: Record<string, unknown>) =>
    ({ id, type, position: { x: 0, y: 0 }, data } as unknown as TypedNode)
  const dataOf = (node: TypedNode) => node.data as Record<string, unknown>
  const multi = { enabled: true, reviewerCount: 2, approvalRule: { type: 'all-required' } }
  const decisions = [{ reviewer: 'Reviewer 1', decision: 'approved', timestamp: 1 }]

  it('strips the keys a write-mode Memory node last stored', () => {
    const { nodes } = stripRunState({ nodes: [n('m', 'memory', { scope: 'workflow', keys: ['a'] }), n('w', 'memory', { mode: 'write', keys: ['a'] })], edges: [] })
    expect(dataOf(nodes[0]).keys).toEqual([])
    expect(dataOf(nodes[1]).keys).toEqual([])
  })

  it('keeps the keys a read-mode Memory node is set to output', () => {
    const { nodes } = stripRunState({ nodes: [n('m', 'memory', { mode: 'read', keys: ['a'] })], edges: [] })
    expect(dataOf(nodes[0]).keys).toEqual(['a'])
  })

  it('strips reviewer decisions and keeps the review settings', () => {
    const { nodes } = stripRunState({ nodes: [n('h', 'human-review', { multiReview: { ...multi, decisions } })], edges: [] })
    expect(dataOf(nodes[0]).multiReview).toEqual(multi)
  })

  it('keeps them on the canvas through an undo', () => {
    const snapshot = { nodes: [n('m', 'memory', { name: 'old', keys: [] }), n('h', 'human-review', { name: 'old', multiReview: multi })], edges: [] }
    const current = { nodes: [n('m', 'memory', { name: 'new', keys: ['a'] }), n('h', 'human-review', { name: 'new', multiReview: { ...multi, decisions } })], edges: [] }
    const { nodes } = withRunStateFrom(snapshot, current)
    expect(dataOf(nodes[0])).toEqual({ name: 'old', keys: ['a'] })
    expect(dataOf(nodes[1])).toEqual({ name: 'old', multiReview: { ...multi, decisions } })
  })

  it('does not put stored keys on a Memory node the snapshot has in read mode', () => {
    const snapshot = { nodes: [n('m', 'memory', { mode: 'read', keys: ['wanted'] })], edges: [] }
    const current = { nodes: [n('m', 'memory', { mode: 'write', keys: ['a'] })], edges: [] }
    expect(dataOf(withRunStateFrom(snapshot, current).nodes[0]).keys).toEqual(['wanted'])
  })
})

describe('prompt versions travel with the workflow', () => {
  const versions = [
    { id: 'a', number: 1, prompt: 'first', savedAt: 1, note: 'first try' },
    { id: 'b', number: 2, prompt: 'second', systemPrompt: 'Be brief.', savedAt: 2 },
  ]
  const agent = { id: 'agent', type: 'agent', position: { x: 0, y: 0 }, data: { name: 'A', prompt: 'second', systemPrompt: 'Be brief.', promptVersions: versions, promptVersion: 2, executionState: 'completed' } } as unknown as TypedNode

  it('keeps them when run state is stripped', () => {
    const { nodes } = stripRunState({ nodes: [agent], edges: [] })
    expect(nodes[0].data).toMatchObject({ promptVersions: versions, promptVersion: 2 })
    expect(nodes[0].data).not.toHaveProperty('executionState')
  })

  it('keeps them through export and import', () => {
    const parsed = parseWorkflowJSON(serializeWorkflow({ nodes: [agent], edges: [], name: 'W' }))
    expect(parsed?.nodes[0].data).toMatchObject({ prompt: 'second', promptVersions: versions, promptVersion: 2 })
  })
})
