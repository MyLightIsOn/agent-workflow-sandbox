import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '@/lib/db/index'
import { deleteRun, getRunById, insertRun, listRuns, updateRun, type RunRow } from '@/lib/db/runs-repo'
import { getBatch, insertBatch, upsertBatchRow } from '@/lib/db/batch-repo'
import { emptyRow } from '@/lib/batch/run-row'

let db: Database.Database
const run = (id: string): RunRow => ({
  id, name: id, started_at: 1, finished_at: null, status: 'cancelled',
  total_cost: null, node_count: 2, workflow: '{"nodes":[],"edges":[]}',
})
const columns = ['Q']
const resultColumns = [{ nodeId: 'r', name: 'Answer' }]

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
  insertRun(db, run('b'), [])
  insertBatch(db, 'b', columns, resultColumns)
})

describe('batch repo', () => {
  it('returns rows in row order', () => {
    upsertBatchRow(db, 'b', emptyRow(1, ['two'], 'done'))
    upsertBatchRow(db, 'b', emptyRow(0, ['one'], 'error'))
    expect(getBatch(db, 'b')).toEqual({
      columns, resultColumns, rows: [emptyRow(0, ['one'], 'error'), emptyRow(1, ['two'], 'done')],
    })
  })

  it('replaces a row saved again', () => {
    upsertBatchRow(db, 'b', emptyRow(0, ['one'], 'running'))
    upsertBatchRow(db, 'b', emptyRow(0, ['one'], 'done'))
    expect(getBatch(db, 'b')!.rows.map((r) => r.status)).toEqual(['done'])
  })

  it('is null for a single run, and goes with its run', () => {
    insertRun(db, run('single'), [])
    expect(getBatch(db, 'single')).toBeNull()
    upsertBatchRow(db, 'b', emptyRow(0, [], 'done'))
    deleteRun(db, 'b')
    expect(db.prepare('SELECT COUNT(*) AS n FROM batch_rows').get()).toEqual({ n: 0 })
    expect(getBatch(db, 'b')).toBeNull()
  })

  it('marks batches in the run list', () => {
    insertRun(db, run('single'), [])
    expect(Object.fromEntries(listRuns(db).map((r) => [r.id, r.is_batch]))).toEqual({ b: 1, single: 0 })
  })

  it('finishes a run', () => {
    expect(updateRun(db, 'b', { status: 'completed', finished_at: 9, total_cost: 0.5 })).toBe(true)
    expect(getRunById(db, 'b')).toMatchObject({ status: 'completed', finished_at: 9, total_cost: 0.5 })
    expect(updateRun(db, 'nope', { status: 'completed', finished_at: 9, total_cost: 0 })).toBe(false)
  })

  it('migrates a database twice without losing runs', () => {
    migrate(db)
    expect(getRunById(db, 'b')).not.toBeNull()
  })
})
