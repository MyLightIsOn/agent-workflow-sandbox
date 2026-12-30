/** The scores of a finished run, as they are saved */

import type { RunStats } from '@/types/stats'
import type { Score } from '@/types/score'

/**
 * One score per scoring node: that of its last execution, since a node in a loop is
 * scored on every pass. A node whose last execution gave no score is left out
 */
export function lastScores(stats: RunStats): Score[] {
  const last = new Map<string, Score | undefined>()
  for (const node of stats.nodes) {
    if (node.score || last.has(node.nodeId)) last.set(node.nodeId, node.score)
  }
  return [...last.values()].filter((score) => score !== undefined)
}
