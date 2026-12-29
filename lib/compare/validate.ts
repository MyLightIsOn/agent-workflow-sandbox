/** Checks compare lanes and ratings that come from a request or a file before they are stored */

import { hasStrings, isListOf, isObject, isString } from '@/lib/batch/validate'
import type { CompareLane, Rating, RatingPatch } from '@/types/compare-run'
import { WHOLE_RUN } from '@/types/compare-run'

export const MAX_NOTES = 10000

const isThumbs = (v: unknown) => v === null || typeof v === 'boolean'
const isStars = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5)
const isNotes = (v: unknown) => typeof v === 'string' && v.length <= MAX_NOTES

function isCompareLane(v: unknown): v is CompareLane {
  return isObject(v)
    && Number.isInteger(v.index)
    && hasStrings(v, ['model', 'displayName'])
    && (v.status === 'completed' || v.status === 'error')
    && (v.error === undefined || isString(v.error))
    && typeof v.live === 'boolean'
    && typeof v.preferred === 'boolean'
    && [v.latencyMs, v.promptTokens, v.completionTokens, v.costUsd].every((n) => Number.isFinite(n))
    && Number.isInteger(v.agentCount) && (v.agentCount as number) >= 0
    && isListOf(v.outputs, (o) => hasStrings(o, ['nodeId', 'nodeName', 'nodeType', 'output']))
}

/** Lanes are numbered 0 to n-1, in any order, and at most one is preferred */
export function isCompareLanes(v: unknown): v is CompareLane[] {
  if (!Array.isArray(v) || v.length === 0 || !v.every(isCompareLane)) return false
  const indexes = new Set(v.map((lane) => lane.index))
  return indexes.size === v.length
    && v.every((lane) => lane.index >= 0 && lane.index < v.length)
    && v.filter((lane) => lane.preferred).length <= 1
}

export function isRatingPatch(v: unknown): v is RatingPatch {
  return isObject(v)
    && (v.thumbs === undefined || isThumbs(v.thumbs))
    && (v.rating === undefined || isStars(v.rating))
    && (v.notes === undefined || isNotes(v.notes))
}

export function isRatings(v: unknown): v is Rating[] {
  return isListOf(v, (r) => isObject(r)
    && hasStrings(r, ['id', 'runId', 'createdAt', 'updatedAt'])
    && Number.isInteger(r.lane) && (r.lane as number) >= WHOLE_RUN
    && isThumbs(r.thumbs)
    && isStars(r.rating)
    && isNotes(r.notes))
}

/** A single or batch run is rated as a whole; a compare run only lane by lane */
export function laneAllowed(lanes: CompareLane[] | null, lane: number): boolean {
  return lanes ? lanes.some((l) => l.index === lane) : lane === WHOLE_RUN
}
