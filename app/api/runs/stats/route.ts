import { NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { getDb } from '@/lib/db/index';
import { getRunStats, getRunTrend, getModelUsage } from '@/lib/db/runs-repo';
import { getContests } from '@/lib/db/compare-repo';
import { summarizeWins } from '@/lib/compare/wins';

export async function GET() {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  try {
    const db = getDb();
    const stats = getRunStats(db);
    const trend = getRunTrend(db, 30);
    const models = getModelUsage(db);
    const wins = summarizeWins(getContests(db));
    return NextResponse.json({ ...stats, trend, models, wins });
  } catch (err) {
    console.error('[GET /api/runs/stats]', err);
    return NextResponse.json({ error: 'Failed to fetch stats' }, { status: 500 });
  }
}
