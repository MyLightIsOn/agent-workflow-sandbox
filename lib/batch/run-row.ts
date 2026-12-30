import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import { runParallel } from '@/lib/execution/parallel-runner'
import type { ExecutionStatus } from '@/lib/execution/node-executor'
import { ExecutionEventEmitter } from '@/lib/execution/events'
import { MemoryManager } from '@/lib/execution/memory-manager'
import { lastScores } from '@/lib/score/from-stats'
import type { Score } from '@/types/score'
import { applyRow } from './columns'
import type { ColumnMapping, NodeOutput, RowResult } from './types'

export function emptyRow(index: number, inputs: string[], status: RowResult['status']): RowResult {
  return {
    index, inputs, status, results: {}, outputs: [],
    latencyMs: 0, promptTokens: 0, completionTokens: 0, costUsd: 0,
  }
}

/** One row of a batch: one run of the workflow with the row's cells in its prompts */
export async function runRow({ nodes, edges, mapping, cells, index, control }: {
  nodes: TypedNode[]
  edges: Edge[]
  mapping: ColumnMapping[]
  cells: string[]
  index: number
  control: { current: ExecutionStatus }
}): Promise<RowResult> {
  const row = emptyRow(index, cells, 'done')
  const byId = new Map(nodes.map((n) => [n.id, n]))
  // A loop body completes once per pass: the last one stands
  const outputs = new Map<string, NodeOutput>()
  let error: string | undefined

  const emitter = new ExecutionEventEmitter()
  emitter.on('node:complete', ({ nodeId, output }) => {
    const nodeName = (byId.get(nodeId)?.data as { name?: string } | undefined)?.name || nodeId
    // A Result's output is its console line; keep the text that reached it
    outputs.set(nodeId, { nodeId, nodeName, output: row.results[nodeId] ?? output })
  })
  emitter.on('node:data', ({ nodeId, patch }) => {
    if (byId.get(nodeId)?.type !== 'result') return
    if (patch.empty) delete row.results[nodeId]
    else row.results[nodeId] = String(patch.preview ?? '')
  })
  emitter.on('node:error', ({ error: message }) => { error ??= message })
  emitter.on('execution:error', ({ message }) => { error ??= message })

  let heldAt: string | undefined
  let scores: Score[] = []
  try {
    const run = await runParallel(applyRow(nodes, mapping, cells), edges, {
      emitter,
      control,
      errorRecovery: { current: null },
      errorPolicy: 'skip',
      reviewPolicy: 'hold',
      globalMemory: new MemoryManager('global'),
      unpaced: true,
    })
    heldAt = run.heldAt
    scores = lastScores(run.stats)
    row.latencyMs = run.stats.totalLatencyMs
    row.promptTokens = run.stats.promptTokens
    row.completionTokens = run.stats.completionTokens
    row.costUsd = run.stats.totalCostUsd
  } catch (thrown) {
    error ??= thrown instanceof Error ? thrown.message : String(thrown)
  }

  row.outputs = [...outputs.values()]
  // A cancelled row is no result, so it keeps no score
  if ((control.current as ExecutionStatus) !== 'cancelled' && scores.length > 0) row.scores = scores
  if ((control.current as ExecutionStatus) === 'cancelled') row.status = 'cancelled'
  else if (error !== undefined) Object.assign(row, { status: 'error', error })
  else if (heldAt) row.status = 'needs-review'
  return row
}
