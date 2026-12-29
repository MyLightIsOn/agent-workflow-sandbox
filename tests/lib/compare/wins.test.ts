import { describe, expect, it } from 'vitest'
import { cumulativeWinsByDay, summarizeWins, winRate, winnersInOrder, type Contest } from '@/lib/compare/wins'

const LUNA = 'openai/gpt-6-luna'
const HAIKU = 'anthropic/claude-haiku-5-5'
const FLASH = 'google/gemini-3.5-flash-lite'

/** A live run between the given models; `winner` is a position in them */
const contest = (startedAt: number, models: string[], winner: number | null = null, mode: Contest['mode'] = 'live'): Contest => ({
  startedAt, mode,
  lanes: models.map((model, i) => ({ model, preferred: i === winner })),
})
const NOTHING = { decided: 0, undecided: 0, mock: 0, models: [], timeline: [] }

describe('summarizeWins', () => {
  it('is empty with no runs', () => {
    expect(summarizeWins([])).toEqual(NOTHING)
  })

  it('counts a win for the preferred lane and a run for every model in it', () => {
    expect(summarizeWins([contest(1, [LUNA, HAIKU], 1)])).toEqual({
      decided: 1,
      undecided: 0,
      mock: 0,
      models: [{ model: HAIKU, wins: 1, runs: 1 }, { model: LUNA, wins: 0, runs: 1 }],
      timeline: [{ startedAt: 1, winner: HAIKU }],
    })
  })

  it('counts a run with no preferred lane for nobody', () => {
    expect(summarizeWins([contest(1, [LUNA, HAIKU])])).toEqual({ ...NOTHING, undecided: 1 })
  })

  it('counts an all-mock run for nobody, preferred lane or not', () => {
    const summary = summarizeWins([contest(1, [LUNA, HAIKU], 0, 'mock'), contest(2, [LUNA, HAIKU], null, 'mock')])
    expect(summary).toEqual({ ...NOTHING, mock: 2 })
  })

  it('counts a part mock run, whose lanes did call their models', () => {
    const summary = summarizeWins([contest(1, [LUNA, HAIKU], 0, 'part-mock')])
    expect(summary.models[0]).toEqual({ model: LUNA, wins: 1, runs: 1 })
  })

  it('leaves out a run where every lane has the same model', () => {
    expect(summarizeWins([contest(1, [LUNA, LUNA], 0), contest(2, [LUNA, LUNA], 0, 'mock')])).toEqual(NOTHING)
  })

  it('counts a model in two lanes of a run once', () => {
    const summary = summarizeWins([contest(1, [LUNA, LUNA, HAIKU], 1)])
    expect(summary.models).toEqual([{ model: LUNA, wins: 1, runs: 1 }, { model: HAIKU, wins: 0, runs: 1 }])
  })

  it('puts the timeline oldest first whatever order the runs come in', () => {
    const summary = summarizeWins([
      contest(30, [LUNA, HAIKU], 0),
      contest(10, [LUNA, HAIKU], 1),
      contest(20, [LUNA, HAIKU]),
    ])
    expect(summary.timeline).toEqual([{ startedAt: 10, winner: HAIKU }, { startedAt: 30, winner: LUNA }])
    expect(summary.undecided).toBe(1)
  })

  it('ranks by wins, then by win rate', () => {
    const summary = summarizeWins([
      contest(1, [LUNA, HAIKU], 0),
      contest(2, [LUNA, HAIKU], 0),
      contest(3, [LUNA, HAIKU], 1),
      contest(4, [LUNA, FLASH], 1),
    ])
    // Haiku and Flash have a win each: Flash won its only run, Haiku one of three
    expect(summary.models).toEqual([
      { model: LUNA, wins: 2, runs: 4 },
      { model: FLASH, wins: 1, runs: 1 },
      { model: HAIKU, wins: 1, runs: 3 },
    ])
  })
})

describe('winRate', () => {
  it('is the share of runs won', () => {
    expect(winRate({ wins: 1, runs: 4 })).toBe(0.25)
  })

  it('is 0 for a model in no run', () => {
    expect(winRate({ wins: 0, runs: 0 })).toBe(0)
  })
})

describe('the chart series', () => {
  // Days are tens: 10 and 11 are one day, 20 the next
  const dayOf = (startedAt: number) => `day ${Math.floor(startedAt / 10)}`
  const { timeline } = summarizeWins([
    contest(10, [LUNA, HAIKU], 1),
    contest(11, [LUNA, HAIKU], 0),
    contest(20, [LUNA, HAIKU], 1),
    contest(40, [LUNA, FLASH], 1),
  ])

  it('lists winners by their first win', () => {
    expect(winnersInOrder(timeline)).toEqual([HAIKU, LUNA, FLASH])
  })

  it('has one point per day with a run, holding the totals at the end of it', () => {
    expect(cumulativeWinsByDay(timeline, [HAIKU, LUNA, FLASH], dayOf)).toEqual([
      { day: 'day 1', totals: { [HAIKU]: 1, [LUNA]: 1, [FLASH]: 0 } },
      { day: 'day 2', totals: { [HAIKU]: 2, [LUNA]: 1, [FLASH]: 0 } },
      { day: 'day 4', totals: { [HAIKU]: 2, [LUNA]: 1, [FLASH]: 1 } },
    ])
  })

  it('keeps the day of a run won by a model that is not drawn', () => {
    expect(cumulativeWinsByDay(timeline, [HAIKU], dayOf)).toEqual([
      { day: 'day 1', totals: { [HAIKU]: 1 } },
      { day: 'day 2', totals: { [HAIKU]: 2 } },
      { day: 'day 4', totals: { [HAIKU]: 2 } },
    ])
  })

  it('is empty with no runs', () => {
    expect(cumulativeWinsByDay([], [HAIKU], dayOf)).toEqual([])
  })
})
