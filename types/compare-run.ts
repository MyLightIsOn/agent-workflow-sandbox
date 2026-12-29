// types/compare-run.ts
// A compare run saved to History: one run with a lane per model, and the ratings given to it.

export interface LaneOutput {
  nodeId: string
  nodeName: string
  nodeType: string
  output: string
}

export interface CompareLane {
  index: number
  model: string            // "provider/model-id"
  displayName: string
  status: 'completed' | 'error'
  error?: string
  live: boolean
  latencyMs: number        // without time paused
  promptTokens: number
  completionTokens: number
  costUsd: number
  agentCount: number       // agent nodes in the workflow, for the model usage chart
  preferred: boolean
  outputs: LaneOutput[]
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
