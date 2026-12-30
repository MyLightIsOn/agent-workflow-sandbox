/** The Score column of the run table */

import type { ScoreSummary } from '@/lib/db/scores-repo'
import { formatScore } from './format'

/** A run's scores in a few words: the score itself when there is one, the count of passes when there are more */
export function summaryText(summary: ScoreSummary | null | undefined): string {
  if (!summary) return ''
  const text = summary.only ? formatScore(summary.only) : `${summary.passed} of ${summary.count} passed`
  return summary.mock ? `${text} · mock` : text
}
