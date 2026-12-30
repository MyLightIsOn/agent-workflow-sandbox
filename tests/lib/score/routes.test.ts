import { beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { NextRequest } from 'next/server'
import { migrate } from '@/lib/db/index'
import { getRunById } from '@/lib/db/runs-repo'
import { GET as listRuns, POST as createRun } from '@/app/api/runs/route'
import { DELETE as deleteRun, GET as getRun } from '@/app/api/runs/[id]/route'
import { GET as exportRun } from '@/app/api/runs/[id]/export/route'
import { POST as importRun } from '@/app/api/runs/import/route'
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
const rules: Score = { nodeId: 'a', nodeName: 'Shape', mode: 'rules', scale: 'pass-fail', value: 0, passed: false, reason: 'Not valid JSON' }
const judged: Score = { nodeId: 'b', nodeName: 'Tone', mode: 'judge', scale: '1-5', value: 4, passed: true, reason: 'Clear.', model: 'openai/gpt-6-luna', mock: true }
const stored = (score: Score) => ({ ...score, lane: -1, row: -1 })

const create = (id: string, scores?: unknown, more: object = {}) => createRun(request({ ...run(id), ...more, scores }))
const get = async (id: string) => (await getRun(request(), params(id))).json()
const exported = async (id: string) => (await exportRun(request(), params(id))).json()
const scoreRows = () => (db.prepare('SELECT COUNT(*) AS n FROM scores').get() as { n: number }).n

describe('saving a run with scores', () => {
  it('keeps them, with no lane and no row', async () => {
    expect((await create('s', [rules, judged])).status).toBe(201)
    expect((await get('s')).scores).toEqual([stored(rules), stored(judged)])
  })

  it('saves a run without scores as before', async () => {
    expect((await create('s')).status).toBe(201)
    expect((await create('t', [])).status).toBe(201)
    expect((await get('s')).scores).toEqual([])
    expect((await get('t')).scores).toEqual([])
  })

  it('puts the summary in the list of runs', async () => {
    await create('s', [rules, judged])
    await create('t')
    const list = await (await listRuns(new NextRequest('http://localhost/api'))).json()
    expect(Object.fromEntries(list.runs.map((r: { id: string; scores: unknown }) => [r.id, r.scores]))).toEqual({
      s: { count: 2, passed: 1, mock: true },
      t: null,
    })
  })

  it.each([
    ['a value off the scale', [{ ...judged, value: 9 }], 'Invalid scores'],
    ['something that is not a list', { nodeId: 'a' }, 'Invalid scores'],
    ['two scores for one node', [rules, { ...rules, value: 1, passed: true }], 'Invalid scores'],
  ])('refuses %s, and stores nothing', async (_why, scores, error) => {
    const response = await create('s', scores)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error })
    expect(getRunById(db, 's')).toBeFalsy()
    expect(scoreRows()).toBe(0)
  })

  it('refuses scores on a batch for now', async () => {
    const response = await create('s', [rules], { batch: { columns: ['Q'], resultColumns: [] } })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Scores are not saved for batch or compare runs yet' })
    expect(getRunById(db, 's')).toBeFalsy()
  })

  it('removes them with the run', async () => {
    await create('s', [rules, judged])
    expect(scoreRows()).toBe(2)
    await deleteRun(request(), params('s'))
    expect(scoreRows()).toBe(0)
  })
})

describe('exporting and importing a run with scores', () => {
  it('carries them in the file and puts them back', async () => {
    await create('s', [rules, judged])
    const file = await exported('s')
    expect(file.version).toBe(1)
    expect(file.scores).toEqual([stored(rules), stored(judged)])

    await deleteRun(request(), params('s'))
    expect((await importRun(request(file))).status).toBe(201)
    expect((await get('s')).scores).toEqual([stored(rules), stored(judged)])
  })

  it('leaves scores out of the file of a run that has none, and imports such a file', async () => {
    await create('s')
    const file = await exported('s')
    expect(file).not.toHaveProperty('scores')

    await deleteRun(request(), params('s'))
    expect((await importRun(request(file))).status).toBe(201)
    expect((await get('s')).scores).toEqual([])
  })

  it.each([
    ['a score that is not valid', [{ ...stored(judged), value: 9 }]],
    ['a score with no lane or row', [judged]],
    ['a score in a lane the run does not have', [{ ...stored(judged), lane: 0 }]],
    ['two scores for one node', [stored(rules), stored(rules)]],
  ])('refuses a file with %s, and stores nothing', async (_why, scores) => {
    await create('s')
    const file = await exported('s')
    await deleteRun(request(), params('s'))

    const response = await importRun(request({ ...file, scores }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Invalid scores in the export' })
    expect(getRunById(db, 's')).toBeFalsy()
  })
})
