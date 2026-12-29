// lib/annotation/api.ts
// Ratings are kept in the database, behind these routes. The demo has none, so it asks for nothing.

import { isDemo } from '@/lib/demo'
import type { Rating, RatingPatch } from '@/types/compare-run'

export async function saveRating(runId: string, lane: number, patch: RatingPatch): Promise<Rating> {
  if (isDemo()) throw new Error('Ratings are not saved in the demo')
  const res = await fetch(`/api/runs/${runId}/ratings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...patch, lane }),
    // Notes still waiting are sent as the tab closes, and must outlive the page
    keepalive: true,
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function fetchAllRatings(): Promise<(Rating & { model: string | null })[]> {
  if (isDemo()) return []
  const res = await fetch('/api/ratings')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()).ratings
}
