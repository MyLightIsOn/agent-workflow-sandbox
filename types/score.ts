// types/score.ts
// The Score node: its settings, and the score it gives the text that reaches it.

export type ScoreScale = 'pass-fail' | '1-5'

/** What a Score node made of its input in one run */
export interface Score {
  nodeId: string
  nodeName: string
  mode: 'judge' | 'rules'
  scale: ScoreScale
  /** 0 or 1 on the pass/fail scale, 1 to 5 on the other */
  value: number
  passed: boolean
  reason: string
  /** The judge's model, "provider/model-id". Absent for rules */
  model?: string
  /** A mock judge gave it: no model was called */
  mock?: boolean
}

/** A score as stored: `lane` and `row` are -1 when the run is not a compare run or a batch */
export interface StoredScore extends Score {
  lane: number
  row: number
}

export type ScoreRule =
  | { id: string; type: 'contains'; text: string; caseSensitive?: boolean }
  | { id: string; type: 'regex'; pattern: string; flags?: string }
  | { id: string; type: 'json' }
  | { id: string; type: 'length'; min?: number; max?: number }

export interface ScoreJudgeSettings {
  /** "provider/model-id" */
  model: string
  rubric: string
  scale: ScoreScale
  /** On the 1-5 scale, a value at or above it passes. Default 3 */
  passMark: number
  /** Unset means mock */
  mode?: 'mock' | 'live'
  /** What a mock judge gives. Unset: a pass, or the pass mark */
  mockValue?: number
}

export interface ScoreData {
  name: string
  mode: 'judge' | 'rules'
  /** Both sets of settings are kept when the mode is switched */
  rules: ScoreRule[]
  judge: ScoreJudgeSettings
  /** Run state: the score of the last run */
  lastScore?: Score
  /** Run state: why the judge gave no score in the last run */
  scoreError?: string
  executionState?: 'idle' | 'executing' | 'completed' | 'error'
  executionError?: string
}

/** What the run table shows of a run's scores, over all its lanes and rows */
export interface ScoreSummary {
  count: number
  passed: number
  /** A mock judge gave at least one of them */
  mock: boolean
  /** The score itself, when the run has just one */
  only?: { scale: ScoreScale; value: number; passed: boolean }
}

/** A longer reason is cut by the executor, so a run with one still saves */
export const MAX_REASON = 10000
