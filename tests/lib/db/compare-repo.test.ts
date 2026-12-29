import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { migrate } from '@/lib/db/index'
import { deleteRun, insertRun, type RunRow } from '@/lib/db/runs-repo'
import { getContests, getLanes, insertLanes, setPreferredLane } from '@/lib/db/compare-repo'
import type { CompareLane } from '@/types/compare-run'

let db: Database.Database
const run = (id: string): RunRow => ({
  id, name: id, started_at: 1, finished_at: 2, status: 'completed',
  total_cost: null, node_count: 2, workflow: '{"nodes":[],"edges":[]}',
})
const lane = (index: number, patch: Partial<CompareLane> = {}): CompareLane => ({
  index, model: 'openai/gpt-6-luna', displayName: 'Luna', status: 'completed', mode: 'mock',
  latencyMs: 10, promptTokens: 3, completionTokens: 4, costUsd: 0.1, agentCount: 1, preferred: false,
  outputs: [{ nodeId: 'a', nodeName: 'Agent', nodeType: 'agent', output: `out ${index}` }],
  ...patch,
})
const preferred = () => getLanes(db, 'c')!.map((l) => l.preferred)

beforeEach(() => {
  db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  migrate(db)
  insertRun(db, run('c'), [])
})

describe('compare repo', () => {
  it('returns lanes in lane order, with outputs', () => {
    const second = lane(1, { model: 'anthropic/claude-haiku-5-5', status: 'error', error: 'boom' })
    insertLanes(db, 'c', [second, lane(0)])
    expect(getLanes(db, 'c')).toEqual([lane(0), second])
  })

  it('keeps two lanes with the same model apart', () => {
    insertLanes(db, 'c', [lane(0), lane(1)])
    expect(getLanes(db, 'c')).toEqual([lane(0), lane(1)])
  })

  it('reads a lane saved with the older live flag as live or mock', () => {
    const old = (index: number, live: boolean) => {
      const { mode: _mode, ...rest } = lane(index)
      return { ...rest, live } as unknown as CompareLane
    }
    insertLanes(db, 'c', [old(0, true), old(1, false)])
    expect(getLanes(db, 'c')).toEqual([lane(0, { mode: 'live' }), lane(1, { mode: 'mock' })])
  })

  it('is null for a run with no lanes', () => {
    expect(getLanes(db, 'c')).toBeNull()
  })

  it('marks one lane preferred at a time', () => {
    insertLanes(db, 'c', [lane(0), lane(1)])
    expect(setPreferredLane(db, 'c', 0)).toBe(true)
    expect(setPreferredLane(db, 'c', 1)).toBe(true)
    expect(preferred()).toEqual([false, true])
    expect(setPreferredLane(db, 'c', 7)).toBe(false)
    expect(preferred()).toEqual([false, true])
    expect(setPreferredLane(db, 'c', null)).toBe(true)
    expect(preferred()).toEqual([false, false])
  })

  it('goes with its run', () => {
    insertLanes(db, 'c', [lane(0)])
    deleteRun(db, 'c')
    expect(getLanes(db, 'c')).toBeNull()
  })

  it('lists compare runs oldest first with the mode and each lane\'s model and preferred mark', () => {
    const haiku = 'anthropic/claude-haiku-5-5'
    const luna = 'openai/gpt-6-luna'
    insertLanes(db, 'c', [lane(0, { mode: 'part-mock' }), lane(1, { mode: 'part-mock', model: haiku })])
    insertRun(db, { ...run('earlier'), started_at: 0 }, [])
    insertLanes(db, 'earlier', [lane(0, { model: haiku }), lane(1)])
    insertRun(db, run('single'), [])
    setPreferredLane(db, 'c', 1)

    expect(getContests(db)).toEqual([
      { startedAt: 0, mode: 'mock', lanes: [{ model: haiku, preferred: false }, { model: luna, preferred: false }] },
      { startedAt: 1, mode: 'part-mock', lanes: [{ model: luna, preferred: false }, { model: haiku, preferred: true }] },
    ])
  })

  it('reads the mode of a run saved with the older live flag', () => {
    const old = (index: number, live: boolean) => {
      const { mode: _mode, ...rest } = lane(index)
      return { ...rest, live } as unknown as CompareLane
    }
    insertLanes(db, 'c', [old(0, true), old(1, true)])
    insertRun(db, { ...run('d'), started_at: 5 }, [])
    insertLanes(db, 'd', [old(0, false), old(1, false)])
    expect(getContests(db).map((contest) => contest.mode)).toEqual(['live', 'mock'])
  })
})
