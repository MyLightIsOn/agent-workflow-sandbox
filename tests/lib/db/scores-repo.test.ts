import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '@/lib/db/index'
import { deleteRun, insertRun, listRuns, type RunRow } from '@/lib/db/runs-repo'
import { getScores, insertScores } from '@/lib/db/scores-repo'
import type { StoredScore } from '@/types/score'

let db: Database.Database
const run = (id: string, startedAt = 1): RunRow => ({
  id, name: id, started_at: startedAt, finished_at: startedAt + 1, status: 'completed',
  total_cost: null, node_count: 2, workflow: '{"nodes":[],"edges":[]}',
})
const rules = (nodeId: string, patch: Partial<StoredScore> = {}): StoredScore => ({
  nodeId, nodeName: `Node ${nodeId}`, mode: 'rules', scale: 'pass-fail', value: 1, passed: true,
  reason: 'The rule passed', lane: -1, row: -1, ...patch,
})
const judged = (nodeId: string, value: number, patch: Partial<StoredScore> = {}): StoredScore => ({
  nodeId, nodeName: `Node ${nodeId}`, mode: 'judge', scale: '1-5', value, passed: value >= 3,
  reason: 'Clear.', model: 'openai/gpt-6-luna', lane: -1, row: -1, ...patch,
})

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
  insertRun(db, run('r'), [])
})

describe('scores repo', () => {
  it('gives back what was saved, in the order it was saved', () => {
    const scores = [rules('a', { value: 0, passed: false, reason: 'Not valid JSON' }), judged('b', 4, { mock: true })]
    insertScores(db, 'r', scores)
    expect(getScores(db, 'r')).toEqual(scores)
  })

  it('orders by lane, then row', () => {
    insertScores(db, 'r', [judged('a', 4, { lane: 1 }), rules('a', { lane: 0, row: 2 }), rules('a', { lane: 0, row: 1 })])
    expect(getScores(db, 'r').map((s) => [s.lane, s.row])).toEqual([[0, 1], [0, 2], [1, -1]])
  })

  it('keeps one score per run, lane, row and node', () => {
    insertScores(db, 'r', [rules('a')])
    expect(() => insertScores(db, 'r', [rules('a')])).toThrow(/UNIQUE constraint/)
  })

  it('has none for a run without scores, or one that does not exist', () => {
    expect(getScores(db, 'r')).toEqual([])
    expect(getScores(db, 'nope')).toEqual([])
  })

  it('goes with its run when the run is deleted', () => {
    insertScores(db, 'r', [rules('a')])
    deleteRun(db, 'r')
    expect(db.prepare('SELECT COUNT(*) AS n FROM scores').get()).toEqual({ n: 0 })
  })
})

describe('listRuns: the score summary', () => {
  const summaries = () => Object.fromEntries(listRuns(db).map((r) => [r.id, r.scores]))

  it('is null for a run with no scores', () => {
    expect(summaries()).toEqual({ r: null })
  })

  it('carries the one score of a run that has one', () => {
    insertScores(db, 'r', [judged('a', 4)])
    expect(summaries().r).toEqual({ count: 1, passed: 1, mock: false, only: { scale: '1-5', value: 4, passed: true } })
  })

  it('counts the passes of a run that has several, and says when any is mock', () => {
    insertRun(db, run('other', 5), [])
    insertScores(db, 'r', [rules('a'), judged('b', 2), judged('c', 5, { mock: true })])
    insertScores(db, 'other', [rules('a', { value: 0, passed: false })])
    expect(summaries()).toEqual({
      r: { count: 3, passed: 2, mock: true },
      other: { count: 1, passed: 0, mock: false, only: { scale: 'pass-fail', value: 0, passed: false } },
    })
  })
})
