// types/compare-run.ts
// A compare run saved to History: one run with a lane per model (or per version of one agent's prompt), and the ratings given to it.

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

/** What a lane of a version compare ran: one wording of one agent's prompt */
export interface LaneVersion {
  agentId: string
  agentName: string
  /** Absent for unsaved text that was never based on a version */
  number?: number
  /** Absent for unsaved text */
  versionId?: string
  /** The text was in the fields, not saved as a version */
  edited: boolean
  prompt: string
  systemPrompt?: string
}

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
  /** Set on a lane of a version compare. A lane without it ran the workflow on `model` */
  version?: LaneVersion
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
