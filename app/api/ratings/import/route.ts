import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { isRatings, laneAllowed } from '@/lib/compare/validate';
import { getDb } from '@/lib/db/index';
import { importRatings } from '@/lib/db/ratings-repo';
import { getLanes } from '@/lib/db/compare-repo';

/**
 * Adds ratings from a file to the runs that are here, leaving the ratings already given.
 * One for a lane its run does not have is skipped, like one for a run that is not here
 */
export async function POST(req: NextRequest) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const ratings: unknown = (await req.json().catch(() => null))?.ratings;
  if (!isRatings(ratings)) {
    return NextResponse.json({ error: 'Invalid ratings' }, { status: 400 });
  }
  try {
    const db = getDb();
    const result = db.transaction(() => {
      const fitting = ratings.filter((r) => laneAllowed(getLanes(db, r.runId), r.lane));
      const { imported } = importRatings(db, fitting);
      return { imported, skipped: ratings.length - imported };
    })();
    return NextResponse.json(result);
  } catch (err) {
    console.error('[POST /api/ratings/import]', err);
    return NextResponse.json({ error: 'Failed to import ratings' }, { status: 500 });
  }
}
