'use client'
import { create } from 'zustand'
import { isDemo } from '@/lib/demo'
import { runBatch } from '@/lib/batch/batch-runner'
import { planBatch } from '@/lib/batch/plan'
import { emptyRow } from '@/lib/batch/run-row'
import { scoreColumns } from '@/lib/batch/score-columns'
import type { Dataset, ResultColumn, RowResult } from '@/lib/batch/types'
import { stripRunState } from '@/lib/parseWorkflow'
import { onWorkflowReplaced, useWorkflowStore } from './workflow-store'

export const DEFAULT_CONCURRENCY = 3
export const MAX_CONCURRENCY = 10
const SAVE_TIMEOUT_MS = 10_000

interface BatchState {
  /** Kept in memory only, so it can be run again after an edit */
  dataset: Dataset | null
  concurrency: number
  rows: RowResult[]
  /** Headers of the table the rows belong to */
  columns: string[]
  resultColumns: ResultColumn[]
  /** One per Score node of the workflow the batch ran */
  scoreColumns: ResultColumn[]
  status: 'idle' | 'running'
  saveError: string | null
  setDataset: (dataset: Dataset) => void
  setConcurrency: (concurrency: number) => void
  start: () => Promise<void>
  stop: () => void
}

/** The batch in flight. One that has been dropped no longer touches the store */
let active: AbortController | null = null

/** The batch whose failed saves are worth showing: the last one started on this workflow */
let latest: AbortController | null = null
/** Batches still running or still saving. Leaving the page would lose what is left of them */
let unfinished = 0

const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

export const useBatchStore = create<BatchState>((set, get) => ({
  dataset: null,
  concurrency: DEFAULT_CONCURRENCY,
  rows: [],
  columns: [],
  resultColumns: [],
  scoreColumns: [],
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
    latest = controller
    unfinished++
    useWorkflowStore.setState({ batchActive: true })
    set({
      status: 'running',
      saveError: null,
      columns: dataset.columns,
      resultColumns: plan.resultColumns,
      scoreColumns: scoreColumns(snapshot.nodes, []),
      rows: dataset.rows.map((cells, i) => emptyRow(i, cells, 'not-run')),
    })
    if (typeof window !== 'undefined') window.addEventListener?.('beforeunload', warnBeforeLeaving)

    // Saved in order, one request at a time; a failure never stops the batch
    const runId = crypto.randomUUID()
    const create = {
      url: '/api/runs',
      method: 'POST',
      body: {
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
      },
    }
    type Request = { url: string; method: string; body: unknown }
    const send = ({ url, method, body }: Request) => fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    })
    const report = (saveError: string | null) => {
      if (latest === controller) set({ saveError })
    }

    let created = false
    /** Not saved yet. What fails stays, and is tried again with the next save */
    const queue: Request[] = []
    const flush = async () => {
      try {
        if (!created) {
          const response = await send(create)
          // 409: an earlier try got there, though its answer did not
          if (!response.ok && response.status !== 409) throw new Error(`HTTP ${response.status}`)
          created = true
        }
        for (const request of [...queue]) {
          const response = await send(request)
          if (response.ok) queue.splice(queue.indexOf(request), 1)
          else report(`Could not save to History: HTTP ${response.status}`)
        }
        if (queue.length === 0) report(null)
      } catch (error) {
        // No answer at all: leave the rest for next time rather than wait on each in turn
        report(`Could not save to History: ${(error as Error).message}`)
      }
    }
    let saving = Promise.resolve()
    const save = (request?: Request) => {
      if (request) queue.push(request)
      saving = saving.then(flush)
    }

    save()
    try {
      const rows = await runBatch({
        nodes: snapshot.nodes,
        edges: snapshot.edges,
        dataset,
        mapping: plan.mapping,
        concurrency,
        signal: controller.signal,
        onRow: (row) => {
          if (row.status !== 'running') save({ url: `/api/runs/${runId}/rows`, method: 'POST', body: row })
          if (active === controller) set((s) => ({ rows: s.rows.map((r) => (r.index === row.index ? row : r)) }))
        },
      })
      save({
        url: `/api/runs/${runId}`,
        method: 'PATCH',
        body: {
          status: controller.signal.aborted ? 'cancelled' : rows.some((r) => r.status === 'error') ? 'error' : 'completed',
          finished_at: Date.now(),
          total_cost: rows.reduce((sum, r) => sum + r.costUsd, 0),
        },
      })
    } finally {
      // The rows are done: Run is free again however long the saving takes
      if (active === controller) {
        active = null
        set({ status: 'idle' })
        useWorkflowStore.setState({ batchActive: false })
      }
      await saving
      if (--unfinished === 0 && typeof window !== 'undefined') window.removeEventListener?.('beforeunload', warnBeforeLeaving)
    }
  },
}))

// Another workflow on the canvas: stop, and drop the previous one's results at once
onWorkflowReplaced(() => {
  const running = active
  active = null
  latest = null
  running?.abort()
  useBatchStore.setState({ status: 'idle', rows: [], columns: [], resultColumns: [], scoreColumns: [], saveError: null })
  useWorkflowStore.setState({ batchActive: false })
})
