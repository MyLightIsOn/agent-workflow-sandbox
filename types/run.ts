import type { ResultColumn } from '@/lib/batch/types'
import type { CompareLane } from './compare-run'
import type { Score } from './score'

/** A single run output stored for annotation in Phase 2. */
export interface StoredRunOutput {
  nodeId: string
  nodeName: string
  model: string
  output: string
  promptTokens: number
  completionTokens: number
  costUsd: number
  latencyMs: number
  status: 'completed' | 'error' | 'skipped'
}

/** A completed workflow run, stored for later annotation (Phase 2). */
export interface StoredRun {
  id: string
  workflowId: string
  createdAt: string   // ISO 8601
  mode: 'single' | 'compare'
  /** For compare runs: the provider model strings. For single: one entry. */
  providers: string[]
  outputs: StoredRunOutput[]
  totalCostUsd: number
}

/** What `POST /api/runs` takes */
export interface CreateRunBody {
  id: string
  name: string
  started_at: number
  finished_at: number | null
  status: 'completed' | 'error' | 'cancelled'
  total_cost: number | null
  node_count: number | null
  workflow: { nodes: unknown[]; edges: unknown[] }
  outputs: Array<{
    id: string
    node_id: string
    node_name: string | null
    output: string | null
  }>
  /** Present for a batch, whose rows are sent one by one as they finish */
  batch?: { columns: string[]; resultColumns: ResultColumn[] }
  /** Present for a compare run */
  compare?: { lanes: CompareLane[] }
  /** What a single run's Score nodes gave, one per node. A compare run's come on its lanes, a batch's with its rows */
  scores?: Score[]
}
