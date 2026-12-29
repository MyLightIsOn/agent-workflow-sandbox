import { beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { NextRequest } from 'next/server'
import { migrate } from '@/lib/db/index'
import { getRunById } from '@/lib/db/runs-repo'
import { getRatings } from '@/lib/db/ratings-repo'
import { GET as listRuns, POST as createRun } from '@/app/api/runs/route'
import { DELETE as deleteRun, GET as getRun } from '@/app/api/runs/[id]/route'
import { GET as exportRun } from '@/app/api/runs/[id]/export/route'
import { POST as importRun } from '@/app/api/runs/import/route'
import { PUT as rate } from '@/app/api/runs/[id]/ratings/route'
import { PUT as prefer } from '@/app/api/runs/[id]/preferred/route'
import { GET as allRatings } from '@/app/api/ratings/route'
import { GET as stats } from '@/app/api/runs/stats/route'
import { POST as importRatings } from '@/app/api/ratings/import/route'
import type { CompareLane, Rating } from '@/types/compare-run'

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
const lane = (index: number): CompareLane => ({
  index, model: `openai/m${index}`, displayName: `M${index}`, status: 'completed', mode: 'mock',
  latencyMs: 5, promptTokens: 1, completionTokens: 2, costUsd: 0.1, agentCount: 1, preferred: false,
  outputs: [{ nodeId: 'r', nodeName: 'Answer', nodeType: 'output', output: 'text' }],
})
const lanes = [lane(0), lane(1)]
const rating = (patch: Partial<Rating>): Rating => ({
  id: 'x', runId: 'c', lane: 0, thumbs: true, rating: 3, notes: 'from a file',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', ...patch,
})

const createCompare = (id = 'c') => createRun(request({ ...run(id), compare: { lanes } }))
const createSingle = (id = 's') => createRun(request(run(id)))
const get = async (id: string) => (await getRun(request(), params(id))).json()
const put = (id: string, body: unknown) => rate(request(body), params(id))
const setPreferred = (id: string, body: unknown) => prefer(request(body), params(id))

describe('saving a compare run', () => {
  it('keeps its lanes, and the list says it is one', async () => {
    expect((await createCompare()).status).toBe(201)
    await createSingle()
    const saved = await get('c')
    expect(saved.compare).toEqual({ lanes })
    expect(saved.ratings).toEqual([])
    expect((await get('s')).compare).toBeNull()
    const list = await (await listRuns(new NextRequest('http://localhost/api'))).json()
    expect(Object.fromEntries(list.runs.map((r: { id: string; is_compare: number }) => [r.id, r.is_compare])))
      .toEqual({ c: 1, s: 0 })
  })

  it.each([
    ['two lanes numbered 0', { lanes: [lane(0), lane(0)] }],
    ['no lanes', {}],
    ['nothing', null],
  ])('refuses %s, and stores nothing', async (_why, compare) => {
    const response = await createRun(request({ ...run('c'), compare }))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Invalid compare lanes' })
    expect(getRunById(db, 'c')).toBeFalsy()
  })
})

describe('a run of two kinds', () => {
  const output = { id: 'o', node_id: 'n', node_name: 'N', output: 'text' }
  const batch = { columns: [], resultColumns: [], rows: [] }

  it.each([
    ['a batch and a compare run', { batch }, 'A run cannot be both a batch and a compare run'],
    ['a compare run with outputs of its own', { outputs: [output] }, 'A compare run keeps its outputs in its lanes'],
  ])('is refused by both routes when it is %s, and nothing is stored', async (_why, extra, error) => {
    const responses = [
      await createRun(request({ ...run('c'), compare: { lanes }, ...extra })),
      await importRun(request({ version: 1, run: run('c'), outputs: [], compare: { lanes }, ...extra })),
    ]
    for (const response of responses) {
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error })
    }
    expect(getRunById(db, 'c')).toBeFalsy()
  })
})

describe('rating a run', () => {
  beforeEach(async () => {
    await createCompare()
    await createSingle()
  })

  it('rates a lane of a compare run', async () => {
    const response = await put('c', { lane: 1, rating: 5 })
    expect(response.status).toBe(200)
    const saved = await response.json()
    expect(saved).toMatchObject({ runId: 'c', lane: 1, rating: 5, thumbs: null, notes: '' })
    expect((await get('c')).ratings).toEqual([saved])
  })

  it('rates a single run as a whole', async () => {
    expect((await put('s', { lane: -1, thumbs: true })).status).toBe(200)
  })

  it.each([
    ['the whole of a compare run', 'c', { lane: -1, rating: 5 }],
    ['a lane that is not there', 'c', { lane: 2, rating: 5 }],
    ['a lane of a single run', 's', { lane: 0, rating: 5 }],
    ['a rating out of range', 'c', { lane: 0, rating: 6 }],
    ['no lane', 'c', { rating: 5 }],
    ['no body', 'c', null],
  ])('refuses %s', async (_why, id, body) => {
    expect((await put(id, body)).status).toBe(400)
    expect(getRatings(db, id)).toEqual([])
  })

  it('does not find an unknown run', async () => {
    expect((await put('nope', { lane: -1, thumbs: true })).status).toBe(404)
  })
})

describe('the preferred lane', () => {
  const preferred = async () => (await get('c')).compare.lanes.map((l: CompareLane) => l.preferred)

  beforeEach(async () => {
    await createCompare()
    await createSingle()
  })

  it('is set and cleared', async () => {
    const response = await setPreferred('c', { lane: 1 })
    expect(await response.json()).toEqual({ ok: true })
    expect(await preferred()).toEqual([false, true])
    expect((await setPreferred('c', { lane: null })).status).toBe(200)
    expect(await preferred()).toEqual([false, false])
  })

  it.each([
    ['a lane of a single run', 's', { lane: 1 }],
    ['none on a single run', 's', { lane: null }],
    ['a lane that is not there', 'c', { lane: 2 }],
    ['a lane that is not a number', 'c', { lane: '1' }],
    ['no lane', 'c', {}],
    ['no body', 'c', null],
  ])('refuses %s', async (_why, id, body) => {
    expect((await setPreferred(id, body)).status).toBe(400)
  })

  it('does not find an unknown run', async () => {
    expect((await setPreferred('nope', { lane: 0 })).status).toBe(404)
  })
})

describe('wins per model', () => {
  const wins = async () => (await (await stats()).json()).wins
  const createLive = () =>
    createRun(request({ ...run('c'), compare: { lanes: lanes.map((l) => ({ ...l, mode: 'live' })) } }))

  it('is empty before any compare run', async () => {
    await createSingle()
    expect(await wins()).toEqual({ decided: 0, undecided: 0, mock: 0, models: [], timeline: [] })
  })

  it('follows the preferred lane of a live run', async () => {
    await createLive()
    expect(await wins()).toMatchObject({ decided: 0, undecided: 1 })

    await setPreferred('c', { lane: 1 })
    expect(await wins()).toEqual({
      decided: 1,
      undecided: 0,
      mock: 0,
      models: [{ model: 'openai/m1', wins: 1, runs: 1 }, { model: 'openai/m0', wins: 0, runs: 1 }],
      timeline: [{ startedAt: 1, winner: 'openai/m1' }],
    })

    await setPreferred('c', { lane: null })
    expect(await wins()).toMatchObject({ decided: 0, undecided: 1, timeline: [] })
  })

  it('gives no win for the preferred lane of a mock run', async () => {
    await createCompare()
    await setPreferred('c', { lane: 1 })
    expect(await wins()).toEqual({ decided: 0, undecided: 0, mock: 1, models: [], timeline: [] })
  })
})

describe('all ratings', () => {
  it('are listed with their models', async () => {
    await createCompare()
    const saved = await (await put('c', { lane: 1, thumbs: false })).json()
    expect(await (await allRatings()).json()).toEqual({ ratings: [{ ...saved, model: 'openai/m1' }] })
  })

  it('are imported without overwriting, skipping runs that are not here', async () => {
    await createCompare()
    const kept = await (await put('c', { lane: 1, rating: 1 })).json()
    const response = await importRatings(request({
      ratings: [rating({ id: 'gone', runId: 'nope' }), rating({ id: 'new' }), rating({ id: 'other', lane: 1 })],
    }))
    expect(await response.json()).toEqual({ imported: 1, skipped: 2 })
    expect(getRatings(db, 'c')).toEqual([rating({ id: 'new' }), kept])
  })

  it('skips those whose lane their run does not have', async () => {
    await createCompare()
    await createSingle()
    const response = await importRatings(request({
      ratings: [
        rating({ id: 'a', lane: 5 }),
        rating({ id: 'b', lane: -1 }),
        rating({ id: 'c', runId: 's', lane: 0 }),
        rating({ id: 'd', runId: 's', lane: -1 }),
      ],
    }))
    expect(await response.json()).toEqual({ imported: 1, skipped: 3 })
    expect(getRatings(db, 'c')).toEqual([])
    expect(getRatings(db, 's')).toEqual([rating({ id: 'd', runId: 's', lane: -1 })])
  })

  it.each([
    ['has no list', {}],
    ['has a rating out of range', { ratings: [rating({ id: 'ok' }), rating({ rating: 9 })] }],
    ['is nothing', null],
  ])('are not imported from a file that %s', async (_why, body) => {
    await createCompare()
    expect((await importRatings(request(body))).status).toBe(400)
    expect(getRatings(db, 'c')).toEqual([])
  })
})

describe('exporting and importing', () => {
  const exported = async (id: string) => (await exportRun(request(), params(id))).json()

  it('brings back a rated compare run as it was', async () => {
    await createCompare()
    await put('c', { lane: 0, thumbs: true, notes: 'good' })
    await put('c', { lane: 1, rating: 2 })
    await setPreferred('c', { lane: 1 })
    const before = await get('c')
    const file = await exported('c')
    expect(file.version).toBe(1)
    await deleteRun(request(), params('c'))
    expect((await importRun(request(file))).status).toBe(201)
    const after = await get('c')
    expect(after.compare).toEqual(before.compare)
    expect(after.compare.lanes[1].preferred).toBe(true)
    expect(after.ratings).toEqual(before.ratings)
    expect(after.ratings).toHaveLength(2)
  })

  it('leaves compare and ratings out of an unrated single run', async () => {
    await createSingle()
    const file = await exported('s')
    expect(file).not.toHaveProperty('compare')
    expect(file).not.toHaveProperty('ratings')
  })

  const file = (extra: Record<string, unknown>) => ({ version: 1, run: run('c'), outputs: [], ...extra })

  it.each([
    ['lanes that are not well formed', { compare: { lanes: [] } }, 'Invalid compare lanes in the export'],
    ['a compare that is nothing', { compare: null }, 'Invalid compare lanes in the export'],
    ['ratings that are not well formed', { compare: { lanes }, ratings: [{ lane: 0 }] }, 'Invalid ratings in the export'],
    ['a rating of a lane that is not there', { compare: { lanes }, ratings: [rating({ lane: 5 })] }, 'Invalid ratings in the export'],
    ['a rating of another run', { compare: { lanes }, ratings: [rating({ runId: 'other' })] }, 'Invalid ratings in the export'],
    ['a lane rating on a single run', { ratings: [rating({ lane: 0 })] }, 'Invalid ratings in the export'],
    ['two ratings of one lane', { compare: { lanes }, ratings: [rating({ id: 'a' }), rating({ id: 'b' })] }, 'Invalid ratings in the export'],
    ['two ratings with one id', { compare: { lanes }, ratings: [rating({}), rating({ lane: 1 })] }, 'Invalid ratings in the export'],
  ])('refuses a file with %s, and stores nothing', async (_why, extra, error) => {
    const response = await importRun(request(file(extra)))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error })
    expect(getRunById(db, 'c')).toBeFalsy()
  })

  it('refuses a rating with the id of another run\'s, and leaves that one', async () => {
    await createSingle()
    const theirs = await (await put('s', { lane: -1, rating: 4 })).json()
    const response = await importRun(request(file({ compare: { lanes }, ratings: [rating({ id: theirs.id })] })))
    expect(response.status).toBe(400)
    expect(getRunById(db, 'c')).toBeFalsy()
    expect(getRatings(db, 's')).toEqual([theirs])
  })
})
