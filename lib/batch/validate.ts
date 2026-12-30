/** Checks a batch that comes from a file or a request before it is stored: the History table trusts its shape */

import type { StoredBatch } from '@/lib/db/batch-repo'
import { hasDistinctNodes, isScores } from '@/lib/score/validate'
import type { ResultColumn, RowResult, RowStatus } from './types'

const STATUSES: RowStatus[] = ['not-run', 'running', 'done', 'needs-review', 'error', 'cancelled']

type Data = Record<string, unknown>

export const isObject = (v: unknown): v is Data => typeof v === 'object' && v !== null && !Array.isArray(v)
export const isListOf = (v: unknown, test: (item: unknown) => boolean) => Array.isArray(v) && v.every(test)
export const isString = (v: unknown) => typeof v === 'string'
export const hasStrings = (v: unknown, keys: string[]) => isObject(v) && keys.every((k) => isString(v[k]))

const isResultColumn = (v: unknown): v is ResultColumn => hasStrings(v, ['nodeId', 'name'])

/** The scores of one row or lane: absent, or one per node */
export const isOwnScores = (v: unknown) => v === undefined || (isScores(v) && hasDistinctNodes(v))

export function isRowResult(v: unknown): v is RowResult {
  return isObject(v)
    && Number.isInteger(v.index) && (v.index as number) >= 0
    && isListOf(v.inputs, isString)
    && STATUSES.includes(v.status as RowStatus)
    && isObject(v.results) && Object.values(v.results).every(isString)
    && isListOf(v.outputs, (o) => hasStrings(o, ['nodeId', 'nodeName', 'output']))
    && (v.error === undefined || isString(v.error))
    && isOwnScores(v.scores)
    && [v.latencyMs, v.promptTokens, v.completionTokens, v.costUsd].every((n) => Number.isFinite(n))
}

export function isStoredBatch(v: unknown): v is StoredBatch {
  return isObject(v)
    && isListOf(v.columns, isString)
    && isListOf(v.resultColumns, isResultColumn)
    && isListOf(v.rows, isRowResult)
    && new Set((v.rows as RowResult[]).map((r) => r.index)).size === (v.rows as RowResult[]).length
}
