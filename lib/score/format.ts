/** How a score is written wherever it is shown */

import type { Score, ScoreScale } from '@/types/score'

/** "Pass", "Fail" or "4 / 5" */
export function formatScore(score: Pick<Score, 'scale' | 'value' | 'passed'>): string {
  if (score.scale === '1-5') return `${score.value} / 5`
  return score.passed ? 'Pass' : 'Fail'
}

/** Whether a value passes: 1 on the pass/fail scale, at or above the pass mark on the other */
export function passedAt(scale: ScoreScale, value: number, passMark: number): boolean {
  return scale === 'pass-fail' ? value === 1 : value >= passMark
}
