import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { getDb } from '@/lib/db/index';
import { listRuns, countRuns, insertRun, type RunRow, type RunOutputRow } from '@/lib/db/runs-repo';
import { insertBatch } from '@/lib/db/batch-repo';
import { insertLanes } from '@/lib/db/compare-repo';
import { isCompareLanes, runShapeError } from '@/lib/compare/validate';
import { insertScores } from '@/lib/db/scores-repo';
import { isScores, scoresError } from '@/lib/score/validate';
import { placedScores } from '@/lib/score/place';
import type { StoredScore } from '@/types/score';
import type { CreateRunBody } from '@/types/run';

export async function GET(req: NextRequest) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  const { searchParams } = req.nextUrl;
  const status = searchParams.get('status') ?? undefined;
  const search = searchParams.get('search') ?? undefined;
  const limit = Math.min(Number(searchParams.get('limit') ?? '25'), 100);
  const offset = Number(searchParams.get('offset') ?? '0');

  try {
    const db = getDb();
    const runs = listRuns(db, { status, search, limit, offset });
    const total = countRuns(db, { status, search });
    return NextResponse.json({ runs, total });
  } catch (err) {
    console.error('[GET /api/runs]', err);
    return NextResponse.json({ error: 'Failed to fetch runs' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  let body: CreateRunBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!body.id || !body.name || !body.started_at || !body.status) {
    return NextResponse.json({ error: 'Missing required fields: id, name, started_at, status' }, { status: 400 });
  }

  if (body.compare !== undefined && !isCompareLanes(body.compare?.lanes)) {
    return NextResponse.json({ error: 'Invalid compare lanes' }, { status: 400 });
  }

  const shapeError = runShapeError(body);
  if (shapeError) {
    return NextResponse.json({ error: shapeError }, { status: 400 });
  }

  if (body.scores !== undefined && !isScores(body.scores)) {
    return NextResponse.json({ error: 'Invalid scores' }, { status: 400 });
  }
  // Scores at the top belong to no lane and no batch row: a single run's. A compare run's come on its lanes
  const scores: StoredScore[] = [
    ...(body.scores ?? []).map((score) => ({ ...score, lane: -1, row: -1 })),
    ...placedScores({ lanes: body.compare?.lanes }),
  ];
  // A batch has no rows yet: theirs come with each row
  const scoreError = scoresError(scores, {
    lanes: body.compare ? body.compare.lanes.map((lane) => lane.index) : null,
    rows: body.batch ? [] : null,
  });
  if (scoreError) {
    return NextResponse.json({ error: scoreError }, { status: 400 });
  }

  const run: RunRow = {
    id: body.id,
    name: body.name,
    started_at: body.started_at,
    finished_at: body.finished_at ?? null,
    status: body.status,
    total_cost: body.total_cost ?? null,
    node_count: body.node_count ?? null,
    workflow: JSON.stringify(body.workflow),
  };

  const outputs: Omit<RunOutputRow, 'run_id'>[] = (body.outputs ?? []).map((o) => ({
    id: o.id,
    node_id: o.node_id,
    node_name: o.node_name ?? null,
    output: o.output ?? null,
  }));

  try {
    const db = getDb();
    db.transaction(() => {
      insertRun(db, run, outputs);
      if (body.batch) insertBatch(db, run.id, body.batch.columns, body.batch.resultColumns);
      if (body.compare) insertLanes(db, run.id, body.compare.lanes);
      insertScores(db, run.id, scores);
    })();
    return NextResponse.json({ id: run.id }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('UNIQUE constraint')) {
      return NextResponse.json({ error: 'Run with this ID already exists' }, { status: 409 });
    }
    console.error('[POST /api/runs]', err);
    return NextResponse.json({ error: 'Failed to save run' }, { status: 500 });
  }
}
