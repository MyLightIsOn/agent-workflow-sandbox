/** Checks on scores that arrive in a request or an imported file */

import { MAX_REASON, type Score, type StoredScore } from '@/types/score'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0

function isScore(v: unknown): v is Score {
  if (!isRecord(v)) return false
  if (!isText(v.nodeId) || !isText(v.nodeName)) return false
  if (v.mode !== 'judge' && v.mode !== 'rules') return false
  if (typeof v.passed !== 'boolean' || !Number.isInteger(v.value)) return false
  const value = v.value as number
  if (v.scale === 'pass-fail') {
    // On this scale the value and the flag say the same thing
    if ((value !== 0 && value !== 1) || v.passed !== (value === 1)) return false
  } else if (v.scale === '1-5') {
    // Here the pass mark decides, and it is not stored
    if (value < 1 || value > 5) return false
  } else return false
  if (typeof v.reason !== 'string' || v.reason.length > MAX_REASON) return false
  if (v.model !== undefined && typeof v.model !== 'string') return false
  if (v.mock !== undefined && typeof v.mock !== 'boolean') return false
  // Rules call no model and only pass or fail
  if (v.mode === 'rules' && (v.model !== undefined || v.mock !== undefined || v.scale !== 'pass-fail')) return false
  return true
}

const isPlace = (v: unknown) => Number.isInteger(v) && (v as number) >= -1

export function isScores(v: unknown): v is Score[] {
  return Array.isArray(v) && v.every(isScore)
}

export function isStoredScores(v: unknown): v is StoredScore[] {
  return Array.isArray(v) && v.every((s) => isScore(s) && isPlace((s as Partial<StoredScore>).lane) && isPlace((s as Partial<StoredScore>).row))
}

/** One score per node: a list from one run, one lane or one row never scores a node twice */
export function hasDistinctNodes(scores: Score[]): boolean {
  return new Set(scores.map((s) => s.nodeId)).size === scores.length
}

/**
 * Why these scores cannot be saved with this run, or null. `lanes` are the lane numbers of a
 * compare run and `rows` the row numbers of a batch; both null is a single run. A score sits on
 * a lane the run has, on a row it has, or on neither, and a node is scored once in each place
 */
export function scoresError(scores: StoredScore[], run: { lanes: number[] | null; rows: number[] | null }): string | null {
  const inPlace = (s: StoredScore) => {
    if (run.lanes) return run.lanes.includes(s.lane) && s.row === -1
    if (run.rows) return s.lane === -1 && run.rows.includes(s.row)
    return s.lane === -1 && s.row === -1
  }
  const repeated = new Set(scores.map((s) => JSON.stringify([s.lane, s.row, s.nodeId]))).size !== scores.length
  return repeated || !scores.every(inPlace) ? 'Invalid scores' : null
}
