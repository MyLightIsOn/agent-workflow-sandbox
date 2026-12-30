import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { isRowResult } from '@/lib/batch/validate';
import { getDb } from '@/lib/db/index';
import { getBatch, upsertBatchRow } from '@/lib/db/batch-repo';
import { replaceRowScores } from '@/lib/db/scores-repo';

/** Saves one finished row of a batch, with the scores it was given */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  const row = await req.json().catch(() => null);
  if (!isRowResult(row)) {
    return NextResponse.json({ error: 'Not a batch row' }, { status: 400 });
  }
  try {
    const db = getDb();
    if (!getBatch(db, id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    db.transaction(() => {
      upsertBatchRow(db, id, row);
      replaceRowScores(db, id, row.index, row.scores ?? []);
    })();
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/runs/[id]/rows]', err);
    return NextResponse.json({ error: 'Failed to save row' }, { status: 500 });
  }
}
