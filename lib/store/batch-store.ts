'use client'
import { create } from 'zustand'
import { isDemo } from '@/lib/demo'
import { runBatch } from '@/lib/batch/batch-runner'
import { planBatch } from '@/lib/batch/plan'
import { emptyRow } from '@/lib/batch/run-row'
import type { Dataset, ResultColumn, RowResult } from '@/lib/batch/types'
import { stripRunState } from '@/lib/parseWorkflow'
import { onWorkflowReplaced, useWorkflowStore } from './workflow-store'

export const DEFAULT_CONCURRENCY = 3
export const MAX_CONCURRENCY = 10

interface BatchState {
  /** Kept in memory only, so it can be run again after an edit */
  dataset: Dataset | null
  concurrency: number
  rows: RowResult[]
  /** Headers of the table the rows belong to */
  columns: string[]
  resultColumns: ResultColumn[]
  status: 'idle' | 'running'
  saveError: string | null
  setDataset: (dataset: Dataset) => void
  setConcurrency: (concurrency: number) => void
  start: () => Promise<void>
  stop: () => void
}

/** The batch in flight. One that has been dropped no longer touches the store */
let active: AbortController | null = null

const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

export const useBatchStore = create<BatchState>((set, get) => ({
  dataset: null,
  concurrency: DEFAULT_CONCURRENCY,
  rows: [],
  columns: [],
  resultColumns: [],
  status: 'idle',
  saveError: null,

  setDataset: (dataset) => set({ dataset }),
  setConcurrency: (n) =>
    set({ concurrency: Math.min(MAX_CONCURRENCY, Math.max(1, Math.round(n) || DEFAULT_CONCURRENCY)) }),

  stop: () => active?.abort(),

  start: async () => {
    const { dataset, concurrency } = get()
    const workflow = useWorkflowStore.getState()
    if (isDemo() || !dataset || active || workflow.executionStatus !== 'idle') return

    // The batch works from the graph as it is now, whatever is edited meanwhile
    const snapshot = structuredClone(stripRunState({ nodes: workflow.nodes, edges: workflow.edges }))
    const plan = planBatch(snapshot.nodes, snapshot.edges, dataset)
    if (plan.problems.length > 0) return

    const controller = new AbortController()
    active = controller
    useWorkflowStore.setState({ batchActive: true })
    set({
      status: 'running',
      saveError: null,
      columns: dataset.columns,
      resultColumns: plan.resultColumns,
      rows: dataset.rows.map((cells, i) => emptyRow(i, cells, 'not-run')),
    })
    if (typeof window !== 'undefined') window.addEventListener?.('beforeunload', warnBeforeLeaving)

    // Saved in order, one request at a time; a failure never stops the batch
    const runId = crypto.randomUUID()
    let saving = Promise.resolve()
    const save = (url: string, method: string, body: unknown) => {
      saving = saving.then(async () => {
        try {
          const response = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
        } catch (error) {
          if (active === controller) set({ saveError: `Could not save to History: ${(error as Error).message}` })
        }
      })
    }

    save('/api/runs', 'POST', {
      id: runId,
      name: workflow.workflowName || 'Untitled',
      started_at: Date.now(),
      finished_at: null,
      // Until it ends; a tab closed part way leaves it like this
      status: 'cancelled',
      total_cost: null,
      node_count: snapshot.nodes.length,
      workflow: snapshot,
      outputs: [],
      batch: { columns: dataset.columns, resultColumns: plan.resultColumns },
    })

    try {
      const rows = await runBatch({
        nodes: snapshot.nodes,
        edges: snapshot.edges,
        dataset,
        mapping: plan.mapping,
        concurrency,
        signal: controller.signal,
        onRow: (row) => {
          if (row.status !== 'running') save(`/api/runs/${runId}/rows`, 'POST', row)
          if (active === controller) set((s) => ({ rows: s.rows.map((r) => (r.index === row.index ? row : r)) }))
        },
      })
      save(`/api/runs/${runId}`, 'PATCH', {
        status: controller.signal.aborted ? 'cancelled' : rows.some((r) => r.status === 'error') ? 'error' : 'completed',
        finished_at: Date.now(),
        total_cost: rows.reduce((sum, r) => sum + r.costUsd, 0),
      })
      await saving
    } finally {
      if (active === controller) {
        active = null
        set({ status: 'idle' })
        useWorkflowStore.setState({ batchActive: false })
        if (typeof window !== 'undefined') window.removeEventListener?.('beforeunload', warnBeforeLeaving)
      }
    }
  },
}))

// Another workflow on the canvas: stop, and drop the previous one's results at once
onWorkflowReplaced(() => {
  const running = active
  active = null
  running?.abort()
  useBatchStore.setState({ status: 'idle', rows: [], columns: [], resultColumns: [], saveError: null })
  useWorkflowStore.setState({ batchActive: false })
  if (typeof window !== 'undefined') window.removeEventListener?.('beforeunload', warnBeforeLeaving)
})
