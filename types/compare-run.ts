// types/compare-run.ts
// A compare run saved to History: one run with a lane per model, and the ratings given to it.

import type { Score } from './score'

export interface LaneOutput {
  nodeId: string
  nodeName: string
  nodeType: string
  output: string
}

/**
 * What the run's model calls (agents and LLM judges) were set to: all mock, some of each, or all
 * live. It is the same for every lane of a run
 */
export type LaneMode = 'mock' | 'part-mock' | 'live'

export interface CompareLane {
  index: number
  model: string            // "provider/model-id"
  displayName: string
  status: 'completed' | 'error'
  error?: string
  mode: LaneMode
  latencyMs: number        // without time paused
  promptTokens: number
  completionTokens: number
  costUsd: number
  agentCount: number       // agent nodes in the workflow, for the model usage chart
  preferred: boolean
  outputs: LaneOutput[]
  /** What the lane's Score nodes gave, one per node. Stored in the `scores` table, not with the lane */
  scores?: Score[]
}

export interface Rating {
  id: string
  runId: string
  lane: number             // -1 = whole run
  thumbs: boolean | null
  rating: number | null
  notes: string
  createdAt: string        // ISO 8601
  updatedAt: string        // ISO 8601
}

export type RatingPatch = Partial<Pick<Rating, 'thumbs' | 'rating' | 'notes'>>

export const WHOLE_RUN = -1
