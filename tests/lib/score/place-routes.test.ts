import { beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { NextRequest } from 'next/server'
import { migrate } from '@/lib/db/index'
import { getRunById } from '@/lib/db/runs-repo'
import { emptyRow } from '@/lib/batch/run-row'
import { GET as listRuns, POST as createRun } from '@/app/api/runs/route'
import { DELETE as deleteRun, GET as getRun } from '@/app/api/runs/[id]/route'
import { POST as saveRow } from '@/app/api/runs/[id]/rows/route'
import { GET as exportRun } from '@/app/api/runs/[id]/export/route'
import { POST as importRun } from '@/app/api/runs/import/route'
import type { CompareLane } from '@/types/compare-run'
import type { Score } from '@/types/score'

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

const request = (body?: unknown) =>
  new NextRequest('http://localhost/api', body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const run = (id: string) => ({
  id, name: 'n', started_at: 1, finished_at: 2, status: 'completed', total_cost: 0, node_count: 1,
  workflow: { nodes: [], edges: [] }, outputs: [],
})
const pass: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 1, passed: true, reason: 'All 1 rules passed' }
const fail: Score = { ...pass, value: 0, passed: false, reason: 'Not valid JSON' }
const judged: Score = { nodeId: 'b', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 4, passed: true, reason: 'Clear.', model: 'openai/gpt-6-luna', mock: true }

const lane = (index: number, scores?: Score[]): CompareLane => ({
  index, model: `openai/m${index}`, displayName: `M${index}`, status: 'completed', mode: 'mock',
  latencyMs: 5, promptTokens: 1, completionTokens: 2, costUsd: 0.1, agentCount: 1, preferred: false,
  outputs: [{ nodeId: 'r', nodeName: 'Answer', nodeType: 'output', output: 'text' }],
  ...(scores ? { scores } : {}),
})
const row = (index: number, scores?: Score[]) => ({ ...emptyRow(index, ['q'], 'done'), ...(scores ? { scores } : {}) })

const createCompare = (lanes: CompareLane[], more: object = {}) => createRun(request({ ...run('c'), compare: { lanes }, ...more }))
const createBatch = () => createRun(request({ ...run('b'), batch: { columns: ['Q'], resultColumns: [] } }))
const postRow = (body: unknown) => saveRow(request(body), params('b'))
const get = async (id: string) => (await getRun(request(), params(id))).json()
const exported = async (id: string) => (await exportRun(request(), params(id))).json()
const scoreRows = () => (db.prepare('SELECT COUNT(*) AS n FROM scores').get() as { n: number }).n
const summaries = async () => {
  const list = await (await listRuns(new NextRequest('http://localhost/api'))).json()
  return Object.fromEntries(list.runs.map((r: { id: string; scores: unknown }) => [r.id, r.scores]))
}

describe('a compare run with scores on its lanes', () => {
  it('gives each lane its own back', async () => {
    expect((await createCompare([lane(0, [pass, judged]), lane(1, [fail])])).status).toBe(201)
    const saved = await get('c')
    expect(saved.compare.lanes.map((l: CompareLane) => l.scores)).toEqual([[pass, judged], [fail]])
    expect(saved.scores).toEqual([
      { ...pass, lane: 0, row: -1 },
      { ...judged, lane: 0, row: -1 },
      { ...fail, lane: 1, row: -1 },
    ])
  })

  it('keeps them in the scores table only', async () => {
    await createCompare([lane(0, [pass]), lane(1, [fail])])
    const stored = db.prepare('SELECT data FROM compare_lanes').all() as { data: string }[]
    expect(stored.map((r) => 'scores' in JSON.parse(r.data))).toEqual([false, false])
    expect(scoreRows()).toBe(2)
  })

  it('leaves a lane with none as it was', async () => {
    await createCompare([lane(0, [pass]), lane(1)])
    const saved = await get('c')
    expect(saved.compare.lanes[1]).toEqual(lane(1))
  })

  it('counts every lane in the list of runs', async () => {
    await createCompare([lane(0, [pass, judged]), lane(1, [fail, judged])])
    expect(await summaries()).toEqual({ c: { count: 4, passed: 3, mock: true } })
  })

  it('refuses scores at the top, and a lane with a score that is not one', async () => {
    expect((await createCompare([lane(0), lane(1)], { scores: [pass] })).status).toBe(400)
    expect((await createCompare([lane(0, [{ ...pass, value: 9 }]), lane(1)])).status).toBe(400)
    expect(getRunById(db, 'c')).toBeFalsy()
    expect(scoreRows()).toBe(0)
  })
})

describe('a batch row with scores', () => {
  beforeEach(async () => { await createBatch() })

  it('gives them back on that row', async () => {
    expect((await postRow(row(0, [pass, judged]))).status).toBe(201)
    expect((await postRow(row(1, [fail]))).status).toBe(201)
    expect((await postRow(row(2))).status).toBe(201)
    const saved = await get('b')
    expect(saved.batch.rows.map((r: { scores?: Score[] }) => r.scores)).toEqual([[pass, judged], [fail], undefined])
    expect(saved.scores).toEqual([
      { ...pass, lane: -1, row: 0 },
      { ...judged, lane: -1, row: 0 },
      { ...fail, lane: -1, row: 1 },
    ])
    expect(await summaries()).toEqual({ b: { count: 3, passed: 2, mock: true } })
  })

  it('keeps them in the scores table only', async () => {
    await postRow(row(0, [pass]))
    const stored = db.prepare('SELECT data FROM batch_rows').get() as { data: string }
    expect(JSON.parse(stored.data)).not.toHaveProperty('scores')
  })

  it('replaces them when the row is saved again', async () => {
    await postRow(row(0, [pass, judged]))
    expect((await postRow(row(0, [fail]))).status).toBe(201)
    expect((await get('b')).batch.rows[0].scores).toEqual([fail])
    expect(scoreRows()).toBe(1)
    // A second save with none leaves none
    await postRow(row(0))
    expect(scoreRows()).toBe(0)
  })

  it('refuses a score that is not one, and a node scored twice, and saves nothing of the row', async () => {
    expect((await postRow(row(0, [{ ...pass, value: 9 }]))).status).toBe(400)
    expect((await postRow(row(0, [pass, fail]))).status).toBe(400)
    expect((await get('b')).batch.rows).toEqual([])
    expect(scoreRows()).toBe(0)
  })

  it('refuses a row numbered below 0, which would put its scores on no row', async () => {
    expect((await postRow(row(-1, [pass]))).status).toBe(400)
    expect(scoreRows()).toBe(0)
  })

  it('does not find a run that is not a batch, and saves nothing on it', async () => {
    await createRun(request(run('s')))
    await createCompare([lane(0), lane(1)])
    for (const id of ['s', 'c', 'nowhere']) {
      expect((await saveRow(request(row(0, [pass])), params(id))).status).toBe(404)
    }
    expect(scoreRows()).toBe(0)
    expect((await get('s')).batch).toBeNull()
  })

  it('removes them with the run', async () => {
    await postRow(row(0, [pass]))
    await deleteRun(request(), params('b'))
    expect(scoreRows()).toBe(0)
  })
})

describe('exporting and importing', () => {
  it('brings a scored batch back as it was', async () => {
    await createBatch()
    await postRow(row(0, [pass, judged]))
    await postRow(row(1, [fail]))
    const before = await get('b')
    const file = await exported('b')
    // One copy in the file: the list at the top
    expect(file.scores).toHaveLength(3)
    expect(file.batch.rows.every((r: object) => !('scores' in r))).toBe(true)

    await deleteRun(request(), params('b'))
    expect((await importRun(request(file))).status).toBe(201)
    expect(await get('b')).toEqual(before)
  })

  it('brings a scored compare run back as it was', async () => {
    await createCompare([lane(0, [pass, judged]), lane(1, [fail])])
    const before = await get('c')
    const file = await exported('c')
    expect(file.scores).toHaveLength(3)

    await deleteRun(request(), params('c'))
    expect((await importRun(request(file))).status).toBe(201)
    expect(await get('c')).toEqual(before)
  })

  it('takes a file whose scores sit on its rows or lanes', async () => {
    const file = { version: 1, run: run('c'), outputs: [], compare: { lanes: [lane(0, [pass]), lane(1, [fail])] } }
    expect((await importRun(request(file))).status).toBe(201)
    expect((await get('c')).compare.lanes.map((l: CompareLane) => l.scores)).toEqual([[pass], [fail]])

    const batch = { columns: ['Q'], resultColumns: [], rows: [row(0, [judged])] }
    expect((await importRun(request({ version: 1, run: run('b'), outputs: [], batch }))).status).toBe(201)
    expect((await get('b')).batch.rows[0].scores).toEqual([judged])
  })

  it.each([
    ['the same score at the top and on its lane', { compare: { lanes: [lane(0, [pass]), lane(1)] }, scores: [{ ...pass, lane: 0, row: -1 }] }],
    ['a score on a lane the run does not have', { compare: { lanes: [lane(0), lane(1)] }, scores: [{ ...pass, lane: 2, row: -1 }] }],
    ['a score on a row the batch does not have', { batch: { columns: ['Q'], resultColumns: [], rows: [row(0)] }, scores: [{ ...pass, lane: -1, row: 1 }] }],
    ['a score on no row of a batch', { batch: { columns: ['Q'], resultColumns: [], rows: [row(0)] }, scores: [{ ...pass, lane: -1, row: -1 }] }],
  ])('refuses a file with %s, and stores nothing', async (_why, parts) => {
    const response = await importRun(request({ version: 1, run: run('x'), outputs: [], ...parts }))
    expect(response.status).toBe(400)
    expect(getRunById(db, 'x')).toBeFalsy()
    expect(scoreRows()).toBe(0)
  })
})
