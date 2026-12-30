import type { Score } from '@/types/score'

export interface Dataset { columns: string[]; rows: string[][] }
export interface ColumnMapping { column: string; index: number; nodeId: string }
export interface ResultColumn { nodeId: string; name: string }
export type RowStatus = 'not-run' | 'running' | 'done' | 'needs-review' | 'error' | 'cancelled'
export interface NodeOutput { nodeId: string; nodeName: string; output: string }

export interface RowResult {
  index: number
  /** In Dataset.columns order */
  inputs: string[]
  status: RowStatus
  /** Result node id -> text; absent if the row did not reach it */
  results: Record<string, string>
  /** Every node that completed; a loop body keeps its last pass */
  outputs: NodeOutput[]
  /** What the row's Score nodes gave, one per node. Stored in the `scores` table, not with the row */
  scores?: Score[]
  error?: string
  latencyMs: number
  promptTokens: number
  completionTokens: number
  costUsd: number
}
