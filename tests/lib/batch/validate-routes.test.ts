import { beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { NextRequest } from 'next/server'
import { migrate } from '@/lib/db/index'
import { getRunById, insertRun } from '@/lib/db/runs-repo'
import { getBatch, insertBatch } from '@/lib/db/batch-repo'
import { emptyRow } from '@/lib/batch/run-row'
import { POST as importRun } from '@/app/api/runs/import/route'
import { PATCH as endRun } from '@/app/api/runs/[id]/route'
import { POST as saveRow } from '@/app/api/runs/[id]/rows/route'

let db: Database.Database
vi.mock('@/lib/db/index', async (original) => ({
  ...(await original<typeof import('@/lib/db/index')>()),
  getDb: () => db,
}))

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
})

const request = (body: unknown) => new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body) })
const run = { id: 'r1', name: 'n', started_at: 1, finished_at: 2, status: 'completed', total_cost: 0, node_count: 1, workflow: { nodes: [], edges: [] } }
const row = {
  ...emptyRow(0, ['one'], 'done'),
  results: { r: 'text' },
  outputs: [{ nodeId: 'r', nodeName: 'Answer', output: 'text' }],
}
const batch = { columns: ['Q'], resultColumns: [{ nodeId: 'r', name: 'Answer' }], rows: [row] }
const imported = (value: unknown) => importRun(request({ version: 1, run, outputs: [], batch: value }))

describe('importing a batch', () => {
  it('takes a well-formed one', async () => {
    expect((await imported(batch)).status).toBe(201)
    expect(getBatch(db, 'r1')).toEqual(batch)
  })

  it.each([
    ['is not an object', 'x'],
    ['has nothing in it', {}],
    ['has columns that are not a list', { ...batch, columns: 'abc' }],
    ['has a result column without a name', { ...batch, resultColumns: [{ nodeId: 'r' }] }],
    ['has rows that are not a list', { ...batch, rows: 'x' }],
    ['has a row with only an index', { ...batch, rows: [{ index: 0 }] }],
    ['has a row with an unknown status', { ...batch, rows: [{ ...row, status: 'weird' }] }],
    ['has a row with no results', { ...batch, rows: [{ ...row, results: null }] }],
    ['has a row with outputs that are not a list', { ...batch, rows: [{ ...row, outputs: 'no' }] }],
    ['has a row with a cost that is not a number', { ...batch, rows: [{ ...row, costUsd: '1' }] }],
    ['has two rows with one index', { ...batch, rows: [row, row] }],
  ])('refuses one that %s, and stores nothing', async (_why, value) => {
    expect((await imported(value)).status).toBe(400)
    expect(getRunById(db, 'r1')).toBeFalsy()
  })
})

describe('saving a row', () => {
  it('refuses a row the History page could not show', async () => {
    insertRun(db, { ...run, id: 'b', workflow: '{}' } as never, [])
    insertBatch(db, 'b', ['Q'], batch.resultColumns)
    const save = (body: unknown) => saveRow(request(body), { params: Promise.resolve({ id: 'b' }) })
    expect((await save({ index: 0, inputs: [] })).status).toBe(400)
    expect((await save(row)).status).toBe(201)
  })
})

describe('a batch in History before it has ended', () => {
  const open = () => {
    insertRun(db, { ...run, id: 'b', finished_at: null, total_cost: null, workflow: '{}' } as never, [])
    insertBatch(db, 'b', ['Q'], batch.resultColumns)
  }
  const params = { params: Promise.resolve({ id: 'b' }) }

  it('shows the cost of the rows saved so far', async () => {
    open()
    await saveRow(request({ ...row, costUsd: 0.25 }), params)
    await saveRow(request({ ...row, index: 1, costUsd: 0.5 }), params)
    await saveRow(request({ ...row, index: 1, costUsd: 0.75 }), params)
    expect(getRunById(db, 'b')!.total_cost).toBe(1)
  })

  it('keeps what a PATCH leaves out', async () => {
    open()
    await endRun(request({ status: 'completed', finished_at: 9, total_cost: 2 }), params)
    expect((await endRun(request({ status: 'error' }), params)).status).toBe(200)
    expect(getRunById(db, 'b')).toMatchObject({ status: 'error', finished_at: 9, total_cost: 2 })
  })
})
