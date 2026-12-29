// lib/compare/wins.ts
// Which model won each saved compare run, for the History page.

import type { LaneMode } from '@/types/compare-run'

/** A saved compare run, as far as winning goes */
export interface Contest {
  startedAt: number
  /** The same for every lane of a run */
  mode: LaneMode
  lanes: { model: string; preferred: boolean }[]
}

export interface ModelWins {
  model: string        // "provider/model-id"
  wins: number
  /** Counted runs the model was in: the ones it could have won */
  runs: number
}

export interface WinPoint {
  startedAt: number
  winner: string
}

export interface WinsSummary {
  /** Runs with a preferred lane, between different models, that called a model: the counted ones */
  decided: number
  /** Runs like those, but with no preferred lane yet */
  undecided: number
  /** Runs between different models that called no model. Their preferred lane is not a win */
  mock: number
  /** Most wins first */
  models: ModelWins[]
  /** One point per counted run, oldest first */
  timeline: WinPoint[]
}

export const EMPTY_WINS: WinsSummary = { decided: 0, undecided: 0, mock: 0, models: [], timeline: [] }

/**
 * A win is the preferred lane of a compare run. Three kinds of run count for nobody: one whose
 * lanes all have the same model, one with no preferred lane, and an all-mock one, where every
 * lane gets the same scripted reply. A model in two lanes of a run entered it once
 */
export function summarizeWins(contests: Contest[]): WinsSummary {
  const byModel = new Map<string, ModelWins>()
  const timeline: WinPoint[] = []
  let undecided = 0
  let mock = 0

  const ordered = [...contests].sort((a, b) => a.startedAt - b.startedAt)
  for (const contest of ordered) {
    const models = new Set(contest.lanes.map((lane) => lane.model))
    if (models.size < 2) continue
    if (contest.mode === 'mock') { mock++; continue }
    const winner = contest.lanes.find((lane) => lane.preferred)?.model
    if (winner === undefined) { undecided++; continue }

    for (const model of models) {
      const entry = byModel.get(model) ?? { model, wins: 0, runs: 0 }
      entry.runs++
      if (winner === model) entry.wins++
      byModel.set(model, entry)
    }
    timeline.push({ startedAt: contest.startedAt, winner })
  }

  const models = [...byModel.values()].sort((a, b) =>
    b.wins - a.wins || winRate(b) - winRate(a) || a.model.localeCompare(b.model))
  return { decided: timeline.length, undecided, mock, models, timeline }
}

/** Share of the runs a model entered that it won, from 0 to 1 */
export function winRate(model: Pick<ModelWins, 'wins' | 'runs'>): number {
  return model.runs === 0 ? 0 : model.wins / model.runs
}

/**
 * The models that have won, in the order of their first win. A model's place here picks its line
 * colour, so a later run never changes the colour of a model already on the chart
 */
export function winnersInOrder(timeline: WinPoint[]): string[] {
  return [...new Set(timeline.map((point) => point.winner))]
}

export interface DayPoint {
  /** What `dayOf` gave for the day */
  day: string
  /** Wins up to the end of the day, by model */
  totals: Record<string, number>
}

/**
 * Running totals of wins for the given models: one point per day that has a counted run. `dayOf`
 * names the day of a time, in the reader's time zone
 */
export function cumulativeWinsByDay(
  timeline: WinPoint[],
  models: string[],
  dayOf: (startedAt: number) => string,
): DayPoint[] {
  const totals: Record<string, number> = Object.fromEntries(models.map((model) => [model, 0]))
  const days: DayPoint[] = []
  for (const point of timeline) {
    if (point.winner in totals) totals[point.winner]++
    const day = dayOf(point.startedAt)
    const last = days[days.length - 1]
    if (last?.day === day) last.totals = { ...totals }
    else days.push({ day, totals: { ...totals } })
  }
  return days
}
