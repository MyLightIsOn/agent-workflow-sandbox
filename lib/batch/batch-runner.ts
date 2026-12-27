import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import type { ExecutionStatus } from '@/lib/execution/node-executor'
import { emptyRow, runRow } from './run-row'
import type { ColumnMapping, Dataset, RowResult } from './types'

/**
 * Runs every row, `concurrency` at a time. Aborting cancels the rows in flight
 * and starts no more. `onRow` fires when a row starts and when it ends.
 */
export async function runBatch({ nodes, edges, dataset, mapping, concurrency, signal, onRow }: {
  nodes: TypedNode[]
  edges: Edge[]
  dataset: Dataset
  mapping: ColumnMapping[]
  concurrency: number
  signal: AbortSignal
  onRow(row: RowResult): void
}): Promise<RowResult[]> {
  const results = dataset.rows.map((cells, i) => emptyRow(i, cells, 'not-run'))
  const controls = new Set<{ current: ExecutionStatus }>()
  const cancelAll = () => controls.forEach((c) => { c.current = 'cancelled' })
  signal.addEventListener('abort', cancelAll)

  let next = 0
  const worker = async () => {
    while (!signal.aborted && next < results.length) {
      const index = next++
      const cells = dataset.rows[index]
      const control: { current: ExecutionStatus } = { current: 'running' }
      controls.add(control)
      onRow(emptyRow(index, cells, 'running'))
      results[index] = await runRow({ nodes, edges, mapping, cells, index, control })
      controls.delete(control)
      onRow(results[index])
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), results.length) }, worker))
  } finally {
    signal.removeEventListener('abort', cancelAll)
  }
  return results
}
