import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isCompareLanes } from '@/lib/compare/validate'
import { cancelCompareRun, pauseCompareRun, resumeCompareRun, startCompareRun } from '@/lib/store/compare-run'
import { initialWorkflowState, useWorkflowStore } from '@/lib/store/workflow-store'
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
