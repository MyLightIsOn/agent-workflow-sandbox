/** Where a score belongs in a run: on a lane of a compare run, on a row of a batch, or on neither */

import type { RowResult } from '@/lib/batch/types'
import type { CompareLane } from '@/types/compare-run'
import type { Score, StoredScore } from '@/types/score'

/**
 * Every score of a run as it is stored. One at the top keeps the lane and row it came with
 * (a run file has them) or gets none; one on a lane or a row gets that lane's or row's number
 */
export function placedScores({ scores = [], lanes, rows }: {
  scores?: Array<Score & { lane?: number; row?: number }>
  lanes?: Pick<CompareLane, 'index' | 'scores'>[] | null
  rows?: Pick<RowResult, 'index' | 'scores'>[]
}): StoredScore[] {
  return [
    ...scores.map((score) => ({ ...score, lane: score.lane ?? -1, row: score.row ?? -1 })),
    ...(lanes ?? []).flatMap((lane) => (lane.scores ?? []).map((score) => ({ ...score, lane: lane.index, row: -1 }))),
    ...(rows ?? []).flatMap((row) => (row.scores ?? []).map((score) => ({ ...score, lane: -1, row: row.index }))),
  ]
}

/** The scores of one lane or row (-1 for neither), without the place */
export function scoresAt(scores: StoredScore[], lane: number, row: number): Score[] {
  return scores
    .filter((score) => score.lane === lane && score.row === row)
    .map(({ lane: _lane, row: _row, ...score }) => score)
}
