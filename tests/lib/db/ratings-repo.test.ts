import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '@/lib/db/index'
import { deleteRun, insertRun, type RunRow } from '@/lib/db/runs-repo'
import { insertLanes } from '@/lib/db/compare-repo'
import { getRatings, importRatings, listRatings, upsertRating } from '@/lib/db/ratings-repo'
import type { Rating } from '@/types/compare-run'

let db: Database.Database
const run = (id: string): RunRow => ({
  id, name: id, started_at: 1, finished_at: 2, status: 'completed',
  total_cost: null, node_count: 2, workflow: '{"nodes":[],"edges":[]}',
})
const imported = (patch: Partial<Rating>): Rating => ({
  id: 'x', runId: 'r', lane: -1, thumbs: false, rating: 2, notes: 'from a file',
  createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-02T00:00:00.000Z', ...patch,
})

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
  insertRun(db, run('r'), [])
})
afterEach(() => { vi.useRealTimers() })

describe('ratings repo', () => {
  it('creates then updates one rating per run and lane', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const first = upsertRating(db, 'r', -1, { thumbs: true })
    vi.setSystemTime(new Date('2026-01-02T00:00:00.000Z'))
    const second = upsertRating(db, 'r', -1, { rating: 4 })
    expect(second).toEqual({
      id: first.id, runId: 'r', lane: -1, thumbs: true, rating: 4, notes: '',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
    })
    expect(getRatings(db, 'r')).toEqual([second])
  })

  it('rates lanes separately', () => {
    upsertRating(db, 'r', 0, { rating: 1 })
    upsertRating(db, 'r', 1, { rating: 5 })
    expect(getRatings(db, 'r').map((r) => [r.lane, r.rating])).toEqual([[0, 1], [1, 5]])
  })

  it('clears a value set to null', () => {
    upsertRating(db, 'r', -1, { thumbs: true, notes: 'kept' })
    expect(upsertRating(db, 'r', -1, { thumbs: null })).toMatchObject({ thumbs: null, notes: 'kept' })
    expect(getRatings(db, 'r')[0].thumbs).toBeNull()
  })

  it('throws for a run that does not exist', () => {
    expect(() => upsertRating(db, 'nope', -1, { thumbs: true })).toThrow()
  })

  it('import skips missing runs and does not overwrite', () => {
    const existing = upsertRating(db, 'r', -1, { rating: 5 })
    const fresh = imported({ id: 'new', lane: 0 })
    const result = importRatings(db, [imported({ id: 'gone', runId: 'nope' }), imported({ id: 'taken' }), fresh])
    expect(result).toEqual({ imported: 1, skipped: 2 })
    expect(getRatings(db, 'r')).toEqual([existing, fresh])
  })

  it('import with overwrite replaces', () => {
    upsertRating(db, 'r', -1, { rating: 5 })
    const next = imported({})
    expect(importRatings(db, [next], { overwrite: true })).toEqual({ imported: 1, skipped: 0 })
    expect(getRatings(db, 'r')).toEqual([next])
  })

  it('import with overwrite does not take another rating\'s id', () => {
    insertRun(db, run('other'), [])
    const theirs = upsertRating(db, 'other', -1, { rating: 5 })
    expect(() => importRatings(db, [imported({ id: 'first', lane: 0 }), imported({ id: theirs.id })], { overwrite: true }))
      .toThrow(/UNIQUE constraint failed: ratings\.id/)
    expect(getRatings(db, 'other')).toEqual([theirs])
    expect(getRatings(db, 'r')).toEqual([])
  })

  it("listRatings gives the lane's model", () => {
    insertLanes(db, 'r', [{
      index: 0, model: 'google/gemini-3.5-flash-lite', displayName: 'Flash', status: 'completed', mode: 'mock',
      latencyMs: 0, promptTokens: 0, completionTokens: 0, costUsd: 0, agentCount: 1, preferred: false, outputs: [],
    }])
    upsertRating(db, 'r', 0, { rating: 3 })
    upsertRating(db, 'r', -1, { rating: 4 })
    expect(Object.fromEntries(listRatings(db).map((r) => [r.lane, r.model])))
      .toEqual({ 0: 'google/gemini-3.5-flash-lite', [-1]: null })
  })

  it('goes with its run', () => {
    upsertRating(db, 'r', -1, { thumbs: true })
    deleteRun(db, 'r')
    expect(listRatings(db)).toEqual([])
  })
})
