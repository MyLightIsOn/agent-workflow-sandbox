/** What a new Score node starts with, and the one line it shows on the canvas */

import type { ScoreData } from '@/types/score'
import { formatScore } from './format'

/** A new node checks rules, and its judge is in mock, as a new agent is */
export function defaultScoreData(model: string): ScoreData {
  return {
    name: 'Score',
    mode: 'rules',
    rules: [],
    judge: { model, rubric: '', scale: 'pass-fail', passMark: 3, mode: 'mock' },
  }
}

/** Caption under the node after a run: "Pass", "4 / 5", "Pass · mock" or "Not scored" */
export function scoreCaption({ lastScore, scoreError }: Pick<ScoreData, 'lastScore' | 'scoreError'>): string | undefined {
  if (lastScore) return `${formatScore(lastScore)}${lastScore.mock ? ' · mock' : ''}`
  return scoreError ? 'Not scored' : undefined
}
