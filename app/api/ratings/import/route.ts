import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { isRatings } from '@/lib/compare/validate';
import { getDb } from '@/lib/db/index';
import { importRatings } from '@/lib/db/ratings-repo';

/** Adds ratings from a file to the runs that are here, leaving the ratings already given */
export async function POST(req: NextRequest) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const ratings: unknown = (await req.json().catch(() => null))?.ratings;
  if (!isRatings(ratings)) {
    return NextResponse.json({ error: 'Invalid ratings' }, { status: 400 });
  }
  try {
    return NextResponse.json(importRatings(getDb(), ratings));
  } catch (err) {
    console.error('[POST /api/ratings/import]', err);
    return NextResponse.json({ error: 'Failed to import ratings' }, { status: 500 });
  }
}
