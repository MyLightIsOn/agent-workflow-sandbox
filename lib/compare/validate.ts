/** Checks compare lanes and ratings that come from a request or a file before they are stored */

import { hasStrings, isListOf, isObject, isOwnScores, isString } from '@/lib/batch/validate'
import type { CompareLane, LaneMode, Rating, RatingPatch } from '@/types/compare-run'
import { WHOLE_RUN } from '@/types/compare-run'

export const MAX_NOTES = 10000

const isThumbs = (v: unknown) => v === null || typeof v === 'boolean'
const isStars = (v: unknown) => v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5)
const isNotes = (v: unknown) => typeof v === 'string' && v.length <= MAX_NOTES

const isLaneMode = (v: unknown): v is LaneMode => v === 'mock' || v === 'part-mock' || v === 'live'

/** A lane saved before `mode` existed has `live` instead: whether any agent was live */
export function laneMode(lane: { mode?: unknown; live?: unknown }): LaneMode {
  if (isLaneMode(lane.mode)) return lane.mode
  return lane.live === true ? 'live' : 'mock'
}

const isPositiveInteger = (v: unknown) => Number.isInteger(v) && (v as number) > 0
const textOrAbsent = (v: unknown) => v === undefined || isString(v)

/** What a lane of a version compare ran */
function isLaneVersion(v: unknown): boolean {
  return isObject(v)
    && hasStrings(v, ['agentId', 'agentName', 'prompt'])
    && (v.number === undefined || isPositiveInteger(v.number))
    && textOrAbsent(v.versionId) && textOrAbsent(v.systemPrompt)
    && typeof v.edited === 'boolean'
}

/** Takes a lane with `mode`, or with the older `live`, which `getLanes` turns into a mode */
function isCompareLane(v: unknown): v is CompareLane {
  return isObject(v)
    && Number.isInteger(v.index)
    && hasStrings(v, ['model', 'displayName'])
    && (v.status === 'completed' || v.status === 'error')
    && (v.error === undefined || isString(v.error))
    && (isLaneMode(v.mode) || (v.mode === undefined && typeof v.live === 'boolean'))
    && typeof v.preferred === 'boolean'
    && [v.latencyMs, v.promptTokens, v.completionTokens, v.costUsd].every((n) => Number.isFinite(n))
    && Number.isInteger(v.agentCount) && (v.agentCount as number) >= 0
    && isListOf(v.outputs, (o) => hasStrings(o, ['nodeId', 'nodeName', 'nodeType', 'output']))
    && isOwnScores(v.scores)
    && (v.version === undefined || isLaneVersion(v.version))
}

/** Lanes are numbered 0 to n-1, in any order, and at most one is preferred */
export function isCompareLanes(v: unknown): v is CompareLane[] {
  if (!Array.isArray(v) || v.length === 0 || !v.every(isCompareLane)) return false
  const indexes = new Set(v.map((lane) => lane.index))
  return indexes.size === v.length
    && v.every((lane) => lane.index >= 0 && lane.index < v.length)
    && v.filter((lane) => lane.preferred).length <= 1
}

/** Why a run with these parts cannot be stored, or null when it can */
export function runShapeError({ batch, compare, outputs }: {
  batch?: unknown
  compare?: unknown
  outputs?: unknown[] | null
}): string | null {
  if (!compare) return null
  if (batch) return 'A run cannot be both a batch and a compare run'
  if (outputs?.length) return 'A compare run keeps its outputs in its lanes'
  return null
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
