import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { getDb } from '@/lib/db/index';
import { getRunById } from '@/lib/db/runs-repo';
import { setPreferredLane } from '@/lib/db/compare-repo';

/** Marks the preferred lane of a compare run, or none with null */
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  const lane: unknown = (await req.json().catch(() => null))?.lane;
  if (lane !== null && !Number.isInteger(lane)) {
    return NextResponse.json({ error: 'Missing or unknown lane' }, { status: 400 });
  }
  try {
    const db = getDb();
    if (!getRunById(db, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!setPreferredLane(db, id, lane as number | null)) {
      return NextResponse.json({ error: 'Not a compare run, or no such lane' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[PUT /api/runs/[id]/preferred]', err);
    return NextResponse.json({ error: 'Failed to set the preferred lane' }, { status: 500 });
  }
}
