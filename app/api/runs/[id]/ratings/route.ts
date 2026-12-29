import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { isRatingPatch, laneAllowed } from '@/lib/compare/validate';
import { getDb } from '@/lib/db/index';
import { getRunById } from '@/lib/db/runs-repo';
import { getLanes } from '@/lib/db/compare-repo';
import { upsertRating } from '@/lib/db/ratings-repo';

/** Rates a run, or one lane of a compare run */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!isRatingPatch(body) || !Number.isInteger((body as { lane?: unknown }).lane)) {
    return NextResponse.json({ error: 'Not a rating' }, { status: 400 });
  }
  const { lane } = body as { lane: number };
  try {
    const db = getDb();
    if (!getRunById(db, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!laneAllowed(getLanes(db, id), lane)) {
      return NextResponse.json({ error: 'No such lane to rate' }, { status: 400 });
    }
    return NextResponse.json(upsertRating(db, id, lane, body));
  } catch (err) {
    console.error('[PUT /api/runs/[id]/ratings]', err);
    return NextResponse.json({ error: 'Failed to save rating' }, { status: 500 });
  }
}
