'use client'
import { buildCompareSave } from '@/lib/compare/build-save'
import { isDemo } from '@/lib/demo'
import { runCompare } from '@/lib/execution/compare-runner'
import type { ExecutionStatus } from '@/lib/execution/parallel-runner'
import type { CreateRunBody } from '@/types/run'
import { onWorkflowReplaced, useWorkflowStore } from './workflow-store'

type Control = { current: ExecutionStatus }

/**
 * Controls of the run in flight, one per lane. The array in the store is a copy
 * for others to read: the header shortens it when a model is removed, and the
 * lane it belonged to still has to be resumed or cancelled.
 */
let active: Control[] | null = null

async function save(body: CreateRunBody): Promise<void> {
  try {
    const response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
  } catch (error) {
    console.error('[auto-save] Failed to save compare run to history:', error)
  }
}

/** Runs the workflow on the canvas once per compare model, side by side, and saves the result to History */
export async function startCompareRun(): Promise<void> {
  const store = useWorkflowStore.getState()
  // Not idle with no compare run active: a single run is in flight
  if (active || store.batchActive || store.executionStatus !== 'idle') return

  // What is saved is what ran, whatever is edited meanwhile: the store replaces these, never changes them
  const { nodes, edges, compareProviders: providers, workflowName } = store
  const startedAt = Date.now()

  // Fresh control objects per run, so cancelling one run can never affect the next
  const controls = providers.map((): Control => ({ current: 'running' }))
  const wasCancelled = () => controls.some((control) => control.current === 'cancelled')
  active = controls
  store.setCompareControls([...controls])
  store.setExecutionStatus('running')
  store.setCompareLogs(providers.map(() => []))
  store.setRunStats(null)

  try {
    const lanes = await runCompare(providers, nodes, edges, store.setCompareLogs, controls)
    if (wasCancelled()) return
    store.setRunStats(lanes.map((lane) => lane.stats))
    // Not waited for: the toolbar is free however long the saving takes. The demo keeps no run history
    if (!isDemo()) {
      void save(buildCompareSave({
        id: crypto.randomUUID(), name: workflowName || 'Untitled', startedAt, nodes, edges, providers, lanes,
      }))
    }
  } finally {
    // After a cancel the toolbar is already idle (and may belong to a newer run)
    if (!wasCancelled()) {
      active = null
      controls.forEach((control) => { control.current = 'idle' })
      store.setExecutionStatus('idle')
    }
  }
}

/** These three do nothing when no compare run is active */
export function pauseCompareRun(): void {
  if (!active) return
  active.forEach((control) => { control.current = 'paused' })
  useWorkflowStore.getState().setExecutionStatus('paused')
}

export function resumeCompareRun(): void {
  if (!active) return
  active.forEach((control) => { control.current = 'running' })
  useWorkflowStore.getState().setExecutionStatus('running')
}

/** Each lane stops at its next checkpoint; anything it logs after this is dropped */
function stopLanes(): void {
  active?.forEach((control) => { control.current = 'cancelled' })
  active = null
}

export function cancelCompareRun(): void {
  if (!active) return
  stopLanes()
  const { setCompareLogs, setExecutionStatus } = useWorkflowStore.getState()
  setCompareLogs((logs) => logs.map((column) => [...column, '🛑 Execution cancelled.']))
  setExecutionStatus('idle')
}

// Another workflow on the canvas: `replaceWorkflow` clears the columns and the status itself
onWorkflowReplaced(stopLanes)
