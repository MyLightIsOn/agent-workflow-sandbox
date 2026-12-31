import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isCompareLanes } from '@/lib/compare/validate'
import { cancelCompareRun, pauseCompareRun, resumeCompareRun, startCompareRun, startVersionCompareRun } from '@/lib/store/compare-run'
import { CURRENT } from '@/lib/prompt-versions/versions'
import { activeVersionCompare, compareColumns, initialWorkflowState, useWorkflowStore } from '@/lib/store/workflow-store'
import { BUILT_IN_TEMPLATES } from '@/lib/templates/built-in'

// Drives a compare run as the editor's Run, Pause, Resume and Cancel buttons do

const store = () => useWorkflowStore.getState()
const template = () => BUILT_IN_TEMPLATES.find((t) => t.name === 'Keyword Router')!.buildWorkflow()

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are whatever was sent
let requests: Array<{ method: string; url: string; body: any }> = []

beforeEach(() => {
  requests = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    requests.push({ method: init.method!, url, body: JSON.parse(init.body as string) })
    return new Response('{}', { status: 201 })
  }))
  useWorkflowStore.setState({ ...initialWorkflowState, ...template(), workflowName: 'W', compareMode: true })
})

afterEach(() => {
  cancelCompareRun()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('compare run', () => {
  it('saves a finished compare run once', async () => {
    const running = startCompareRun()
    expect(store().executionStatus).toBe('running')
    await running

    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      method: 'POST', url: '/api/runs',
      body: { name: 'W', status: 'completed', node_count: template().nodes.length, outputs: [] },
    })
    const { lanes } = requests[0].body.compare
    expect(lanes).toHaveLength(2)
    expect(isCompareLanes(lanes)).toBe(true)
    expect(lanes.map((l: { model: string }) => l.model)).toEqual(store().compareProviders.map((p) => p.model))
    expect(lanes.every((l: { outputs: unknown[] }) => l.outputs.length > 0)).toBe(true)

    expect(store().executionStatus).toBe('idle')
    expect(store().compareControls.map((c) => c.current)).toEqual(['idle', 'idle'])
    expect(store().runStats?.map((s) => s.provider)).toEqual(store().compareProviders.map((p) => p.model))
  })

  it('does not save a cancelled run', async () => {
    const running = startCompareRun()
    cancelCompareRun()
    expect(store().executionStatus).toBe('idle')
    expect(store().compareLogs.map((column) => column.at(-1))).toEqual(['🛑 Execution cancelled.', '🛑 Execution cancelled.'])
    await running

    expect(requests).toEqual([])
    expect(store().runStats).toBeNull()
  })

  it('leaves a newer run alone when a cancelled one ends', async () => {
    const first = startCompareRun()
    cancelCompareRun()
    const second = startCompareRun()
    await first
    expect(store().executionStatus).toBe('running')
    await second

    expect(requests).toHaveLength(1)
    expect(store().executionStatus).toBe('idle')
  })

  it('does not save when the workflow is replaced mid-run', async () => {
    const running = startCompareRun()
    store().replaceWorkflow({ nodes: [], edges: [], name: 'Other' })
    await running

    expect(requests).toEqual([])
    expect(store().runStats).toBeNull()
  })

  it('holds at a pause and carries on after it', async () => {
    let done = false
    const running = startCompareRun().then(() => { done = true })
    pauseCompareRun()
    expect(store().executionStatus).toBe('paused')
    await vi.waitFor(() => expect(store().compareLogs.every((column) => column.some((l) => l.includes('paused')))).toBe(true))
    expect(done).toBe(false)

    resumeCompareRun()
    expect(store().executionStatus).toBe('running')
    await running
    expect(requests).toHaveLength(1)
  })

  // What the header does when a model's pill is removed: the array in the store is shortened in place
  const removeSecondModel = () => {
    store().setCompareProviders(store().compareProviders.slice(0, 1))
    store().compareControls.splice(1)
  }

  it('resumes a lane whose model was removed during the pause', async () => {
    const running = startCompareRun()
    pauseCompareRun()
    removeSecondModel()
    resumeCompareRun()
    await running

    expect(requests).toHaveLength(1)
    expect(requests[0].body.compare.lanes).toHaveLength(2)
    expect(store().executionStatus).toBe('idle')
  })

  it.each([
    ['cancelling', () => cancelCompareRun()],
    ['replacing the workflow', () => store().replaceWorkflow({ nodes: [], edges: [] })],
  ])('%s stops a lane whose model was removed', async (_case, stop) => {
    const running = startCompareRun()
    const controls = [...store().compareControls]
    pauseCompareRun()
    removeSecondModel()
    stop()

    expect(controls.map((c) => c.current)).toEqual(['cancelled', 'cancelled'])
    await running
    expect(requests).toEqual([])
    expect(store().executionStatus).toBe('idle')
  })

  it('does not start a second run over one in flight', async () => {
    const running = startCompareRun()
    await startCompareRun()
    expect(store().executionStatus).toBe('running')
    await running
    expect(requests).toHaveLength(1)
  })

  it('does not start while a single run is running', async () => {
    const running = store().run()
    const { compareLogs, compareControls } = store()
    await startCompareRun()
    expect(store().executionStatus).toBe('running')
    expect(store().compareLogs).toBe(compareLogs)
    expect(store().compareControls).toBe(compareControls)
    await running

    expect(requests).toHaveLength(1)
    expect(requests[0].body).not.toHaveProperty('compare')
    expect(store().executionStatus).toBe('idle')
  })

  it('keeps a single run from starting until it ends', async () => {
    const running = startCompareRun()
    const { executionControl, logs } = store()
    await store().run()
    expect(store().executionStatus).toBe('running')
    expect(store().executionControl).toBe(executionControl)
    expect(store().logs).toBe(logs)
    await running
    expect(requests).toHaveLength(1)
    expect(requests[0].body).toHaveProperty('compare')

    await store().run()
    expect(requests).toHaveLength(2)
    expect(requests[1].body).not.toHaveProperty('compare')
  })

  it('lets a single run start right after a cancel', async () => {
    const cancelled = startCompareRun()
    cancelCompareRun()
    const running = store().run()
    await cancelled
    await running
    expect(requests).toHaveLength(1)
    expect(requests[0].body).toMatchObject({ status: 'completed' })
    expect(requests[0].body).not.toHaveProperty('compare')
  })

  it('does nothing on pause, resume or cancel when no compare run is active', () => {
    const before = store()
    pauseCompareRun()
    resumeCompareRun()
    cancelCompareRun()
    expect(store()).toBe(before)
    expect(store().compareControls.map((c) => c.current)).toEqual(['idle', 'idle'])
  })

  it('saves nothing in the demo', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO', '1')
    await startCompareRun()
    expect(requests).toEqual([])
  })

  it('saves the graph as it was at the start', async () => {
    const { id, data } = store().nodes[0]
    const name = (data as { name: string }).name
    const running = startCompareRun()
    store().updateNodeData(id, { name: 'Renamed' })
    store().setWorkflowName('Renamed workflow')
    store().setCompareProviders([{ model: 'openai/other', displayName: 'Other', isLocked: false }])
    await running

    const { body } = requests[0]
    expect(body.name).toBe('W')
    expect(body.workflow.nodes[0].data.name).toBe(name)
    expect(body.compare.lanes.map((l: { model: string }) => l.model)).toEqual(initialWorkflowState.compareProviders.map((p) => p.model))
  })

  it('does not start during a batch', async () => {
    useWorkflowStore.setState({ batchActive: true })
    await startCompareRun()
    expect(requests).toEqual([])
    expect(store().executionStatus).toBe('idle')
    expect(store().runStats).toBeNull()
  })

  it.each([
    ['the request fails', () => Promise.reject(new Error('offline'))],
    ['the server refuses it', () => Promise.resolve(new Response('{}', { status: 400 }))],
  ])('logs it when %s, and the run still ends', async (_case, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await startCompareRun()

    expect(store().executionStatus).toBe('idle')
    expect(store().runStats).toHaveLength(2)
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith(expect.stringContaining('[auto-save]'), expect.any(Error)))
  })
})

describe('version compare', () => {
  const versions = [
    { id: 'one', number: 1, prompt: 'three points', savedAt: 1 },
    { id: 'two', number: 2, prompt: 'five points', systemPrompt: 'Be brief.', savedAt: 2 },
  ]
  const threeModels = [...initialWorkflowState.compareProviders, { model: 'google/x', displayName: 'X', isLocked: false }]
  let agentId = ''

  /** The template with two saved versions on its first agent, the fields holding `prompt`, and three models listed */
  const setUp = (prompt = 'five points', systemPrompt: string | null = 'Be brief.') => {
    const { nodes, edges } = template()
    agentId = nodes.find((n) => n.type === 'agent')!.id
    useWorkflowStore.setState({
      ...initialWorkflowState, edges, workflowName: 'W',
      nodes: nodes.map((n) => (n.id === agentId
        ? { ...n, data: { ...n.data, name: 'Summariser', model: 'google/own', prompt, systemPrompt: systemPrompt ?? undefined, promptVersions: versions, promptVersion: 2 } }
        : n)) as typeof nodes,
      compareProviders: threeModels, compareLogs: [[], [], []],
    })
  }
  const pair = (sides: [string, string] = ['one', 'two']) => ({ agentId, sides })

  it('switches to Compare with two columns named by version, and keeps the model list', () => {
    setUp()
    store().setVersionCompare(pair())

    expect(store().compareMode).toBe(true)
    expect(store().compareLogs).toEqual([[], []])
    expect(store().compareProviders).toBe(threeModels)
    expect(compareColumns(store())).toEqual([
      { model: 'google/own', displayName: 'v1', isLocked: false, detail: 'Summariser' },
      { model: 'google/own', displayName: 'v2', isLocked: false, detail: 'Summariser' },
    ])
    expect(activeVersionCompare(store())?.sides.map((side) => side.label)).toEqual(['v1', 'v2'])
  })

  it('gives the model list its columns back when it ends', () => {
    setUp()
    store().setVersionCompare(pair())
    store().setVersionCompare(null)

    expect(store().compareMode).toBe(true)
    expect(store().compareLogs).toEqual([[], [], []])
    expect(compareColumns(store())).toEqual(threeModels)
  })

  it.each([
    ['leaving Compare', () => store().setCompareMode(false)],
    ['replacing the workflow', () => store().replaceWorkflow({ nodes: [], edges: [] })],
  ])('ends on %s', (_case, leave) => {
    setUp()
    store().setVersionCompare(pair())
    leave()
    expect(store().versionCompare).toBeNull()
    expect(store().compareLogs).toEqual([[], [], []])
  })

  it('stays a version compare when Compare is left and entered again during its run', async () => {
    setUp()
    const running = startVersionCompareRun(pair())
    store().setCompareMode(false)
    store().setCompareMode(true)
    // The lanes still streaming are versions, not the models listed
    expect(compareColumns(store()).map((column) => column.displayName)).toEqual(['v1', 'v2'])
    await running
    expect(requests[0].body.compare.lanes.map((l: { displayName: string }) => l.displayName)).toEqual(['v1', 'v2'])

    store().setCompareMode(false)
    expect(store().versionCompare).toBeNull()
  })

  it('runs two lanes that differ only in the version, and saves which each ran', async () => {
    setUp()
    await startVersionCompareRun(pair())

    expect(requests).toHaveLength(1)
    const { body } = requests[0]
    const { lanes } = body.compare
    expect(isCompareLanes(lanes)).toBe(true)
    expect(lanes.map((l: { model: string; displayName: string }) => [l.model, l.displayName])).toEqual([['google/own', 'v1'], ['google/own', 'v2']])
    expect(lanes.map((l: { version: unknown }) => l.version)).toEqual([
      { agentId, agentName: 'Summariser', number: 1, versionId: 'one', edited: false, prompt: 'three points' },
      { agentId, agentName: 'Summariser', number: 2, versionId: 'two', edited: false, prompt: 'five points', systemPrompt: 'Be brief.' },
    ])
    expect(lanes.every((l: { outputs: unknown[]; status: string }) => l.outputs.length > 0 && l.status === 'completed')).toBe(true)
    // The canvas as it was, not either lane's graph
    const saved = body.workflow.nodes.find((n: { id: string }) => n.id === agentId).data
    expect(saved).toMatchObject({ prompt: 'five points', promptVersion: 2 })
    expect(store().runStats?.map((s) => s.provider)).toEqual(['v1', 'v2'])
    expect(store().versionCompare).toEqual(pair())
    expect(store().executionStatus).toBe('idle')
  })

  it('runs the unsaved text in the fields against a version, again and again', async () => {
    setUp('seven points', null)
    await startVersionCompareRun(pair(['two', CURRENT]))
    store().setNodes((nodes) => nodes.map((n) => (n.id === agentId ? { ...n, data: { ...n.data, prompt: 'nine points' } } : n)) as typeof nodes)
    await startCompareRun()

    expect(requests.map((r) => r.body.compare.lanes[1].version)).toEqual([
      { agentId, agentName: 'Summariser', number: 2, edited: true, prompt: 'seven points' },
      { agentId, agentName: 'Summariser', number: 2, edited: true, prompt: 'nine points' },
    ])
    expect(requests[1].body.compare.lanes[1].displayName).toBe('v2, edited')
  })

  it('ends, and runs nothing, when the pair is gone at the next run', async () => {
    setUp('seven points', null)
    await startVersionCompareRun(pair(['two', CURRENT]))
    // The edit is typed back: both sides would be version 2
    store().setNodes((nodes) => nodes.map((n) => (n.id === agentId ? { ...n, data: { ...n.data, prompt: 'five points', systemPrompt: 'Be brief.' } } : n)) as typeof nodes)
    expect(activeVersionCompare(store())).toBeNull()
    // What the two columns hold is still the last version compare, not any model's output
    expect(compareColumns(store()).map((column) => column.displayName)).toEqual(['Lane 1', 'Lane 2'])

    await startCompareRun()

    expect(requests).toHaveLength(1)
    expect(store().versionCompare).toBeNull()
    expect(store().executionStatus).toBe('idle')
    expect(store().compareLogs).toHaveLength(3)
    expect(store().compareLogs.every((column) => column.length === 1 && column[0].includes('version compare ended'))).toBe(true)
    expect(compareColumns(store())).toEqual(threeModels)
  })

  it('does not start from a pair that does not stand', async () => {
    setUp()
    await startVersionCompareRun(pair(['one', 'gone']))
    expect(requests).toEqual([])
    expect(store().versionCompare).toBeNull()
    expect(store().compareMode).toBe(false)
  })

  it('does not start during a run or a batch', async () => {
    setUp()
    useWorkflowStore.setState({ batchActive: true })
    await startVersionCompareRun(pair())
    expect(store().versionCompare).toBeNull()

    useWorkflowStore.setState({ batchActive: false })
    const running = store().run()
    await startVersionCompareRun(pair())
    expect(store().versionCompare).toBeNull()
    await running
    expect(requests).toHaveLength(1)
    expect(requests[0].body).not.toHaveProperty('compare')
  })

  const type = (prompt: string, systemPrompt?: string) =>
    store().setNodes((nodes) => nodes.map((n) => (n.id === agentId ? { ...n, data: { ...n.data, prompt, systemPrompt } } : n)) as typeof nodes)
  const names = () => compareColumns(store()).map((column) => column.displayName)

  it('keeps naming the lanes by what is running when the pair goes during the run', async () => {
    setUp('seven points', null)
    const running = startVersionCompareRun(pair(['two', CURRENT]))
    // The edit is typed back while both lanes stream
    type('five points', 'Be brief.')
    expect(names()).toEqual(['v2', 'v2, edited'])
    expect(activeVersionCompare(store())?.sides[1].version.prompt).toBe('seven points')
    await running

    expect(names()).toEqual(['Lane 1', 'Lane 2'])
    expect(activeVersionCompare(store())).toBeNull()
  })

  it.each([
    ['cancelled', () => cancelCompareRun()],
    ['replaced by another workflow', () => store().replaceWorkflow({ nodes: [], edges: [] })],
  ])('is no longer running once %s', async (_case, stop) => {
    setUp()
    const running = startVersionCompareRun(pair())
    expect(store().versionRun?.sides.map((side) => side.label)).toEqual(['v1', 'v2'])
    stop()
    expect(store().versionRun).toBeNull()
    await running
    expect(requests).toEqual([])
  })

  it('pauses and resumes like any compare run', async () => {
    setUp()
    const running = startVersionCompareRun(pair())
    pauseCompareRun()
    expect(store().executionStatus).toBe('paused')
    expect(names()).toEqual(['v1', 'v2'])
    resumeCompareRun()
    await running
    expect(requests[0].body.compare.lanes.map((l: { displayName: string }) => l.displayName)).toEqual(['v1', 'v2'])
    expect(store().versionRun).toBeNull()
  })

  it.each([
    ['ends', async (running: Promise<void>) => { await running }],
    ['is cancelled', async (running: Promise<void>) => { cancelCompareRun(); await running }],
  ])('ends with its run when Compare was left and the run %s', async (_case, finish) => {
    setUp()
    const running = startVersionCompareRun(pair())
    store().setCompareMode(false)
    expect(store().versionCompare).toEqual(pair())
    await finish(running)

    expect(store().versionCompare).toBeNull()
    store().setCompareMode(true)
    expect(compareColumns(store())).toEqual(threeModels)
  })

  it('does not start from two sides that hold the same text', async () => {
    // The edit in the fields happens to be version 1
    setUp('three points', null)
    await startVersionCompareRun(pair(['one', CURRENT]))
    expect(requests).toEqual([])
    expect(store().versionCompare).toBeNull()
  })

  it('runs nothing, and stays, when both sides have come to hold the same text', async () => {
    setUp('seven points', null)
    await startVersionCompareRun(pair(['one', CURRENT]))
    type('three points')
    await startCompareRun()

    expect(requests).toHaveLength(1)
    expect(store().executionStatus).toBe('idle')
    expect(store().compareLogs).toHaveLength(2)
    expect(store().compareLogs.every((column) => column.at(-1)!.includes('same text'))).toBe(true)
    expect(store().versionCompare).toEqual(pair(['one', CURRENT]))

    type('nine points')
    await startCompareRun()
    expect(requests).toHaveLength(2)
  })

  it('takes its run stats with it when it ends', async () => {
    setUp()
    await startVersionCompareRun(pair())
    expect(store().runStats).not.toBeNull()
    store().setVersionCompare(null)
    expect(store().runStats).toBeNull()
  })

  it('leaves a model compare as it was', async () => {
    setUp()
    useWorkflowStore.setState({ compareMode: true })
    await startCompareRun()
    expect(requests[0].body.compare.lanes.map((l: { model: string }) => l.model)).toEqual(threeModels.map((p) => p.model))
    expect(requests[0].body.compare.lanes.some((l: object) => 'version' in l)).toBe(false)
  })
})

