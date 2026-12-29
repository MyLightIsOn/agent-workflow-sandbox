// lib/annotation/copy-local.ts
// Ratings used to be kept in localStorage. This copies them to the database, once.

import { getAnnotations } from '@/lib/annotation/storage'
import { isRatings } from '@/lib/compare/validate'
import { isDemo } from '@/lib/demo'
import { WHOLE_RUN, type Rating } from '@/types/compare-run'
import type { Annotation } from '@/types'

export const COPIED_KEY = 'agent-workflow-sandbox:annotations-copied'

const toRating = ({ id, runId, thumbs, rating, notes, createdAt, updatedAt }: Annotation): Rating =>
  ({ id, runId, lane: WHOLE_RUN, thumbs, rating, notes, createdAt, updatedAt })

/**
 * Only ratings of a whole run are copied. The old ones stay where they were. Rejects when the
 * server does not take them, and then they are copied the next time
 */
export async function copyLocalRatings(): Promise<void> {
  if (isDemo() || localStorage.getItem(COPIED_KEY)) return
  const stored: unknown = getAnnotations()
  const found = Array.isArray(stored) ? (stored as (Annotation | null)[]) : []
  const ratings = found
    .filter((a): a is Annotation => a?.provider === null)
    .map(toRating)
    // The server refuses the whole request over one bad rating
    .filter((r) => isRatings([r]))
  if (ratings.length === 0) {
    localStorage.setItem(COPIED_KEY, '1')
    return
  }
  const res = await fetch('/api/ratings/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ratings }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  localStorage.setItem(COPIED_KEY, '1')
  const { imported, skipped } = await res.json()
  console.info(
    `[ratings] copied from this browser: ${found.length} found, ${ratings.length} sent, ${imported} saved, ${skipped} skipped`,
  )
}
