import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { getDb } from '@/lib/db/index';
import { getRunById, deleteRun, updateRun } from '@/lib/db/runs-repo';
import { getBatch } from '@/lib/db/batch-repo';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  try {
    const run = getRunById(getDb(), id);
    if (!run) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ...run, batch: getBatch(getDb(), id) });
  } catch (err) {
    console.error('[GET /api/runs/[id]]', err);
    return NextResponse.json({ error: 'Failed to fetch run' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || !['completed', 'error', 'cancelled'].includes(body.status)) {
    return NextResponse.json({ error: 'Missing or unknown status' }, { status: 400 });
  }
  try {
    const updated = updateRun(getDb(), id, {
      status: body.status,
      finished_at: body.finished_at ?? null,
      total_cost: body.total_cost ?? null,
    });
    if (!updated) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[PATCH /api/runs/[id]]', err);
    return NextResponse.json({ error: 'Failed to update run' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { id } = await params;
  try {
    const deleted = deleteRun(getDb(), id);
    if (!deleted) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /api/runs/[id]]', err);
    return NextResponse.json({ error: 'Failed to delete run' }, { status: 500 });
  }
}
