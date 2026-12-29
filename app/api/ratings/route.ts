import { NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { getDb } from '@/lib/db/index';
import { listRatings } from '@/lib/db/ratings-repo';

export async function GET() {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ratings: listRatings(getDb()) });
  } catch (err) {
    console.error('[GET /api/ratings]', err);
    return NextResponse.json({ error: 'Failed to fetch ratings' }, { status: 500 });
  }
}
