import { NextRequest, NextResponse } from 'next/server';
import { demoBlocked } from '@/lib/demo-guard';
import { isStoredBatch } from '@/lib/batch/validate';
import { getDb } from '@/lib/db/index';
import { insertRun, type RunRow, type RunOutputRow } from '@/lib/db/runs-repo';
import { insertBatch, upsertBatchRow, type StoredBatch } from '@/lib/db/batch-repo';
import { insertLanes } from '@/lib/db/compare-repo';
import { importRatings } from '@/lib/db/ratings-repo';
import { isCompareLanes, isRatings, laneAllowed, runShapeError } from '@/lib/compare/validate';
import type { CompareLane, Rating } from '@/types/compare-run';
import { insertScores } from '@/lib/db/scores-repo';
import { isStoredScores, scoresError } from '@/lib/score/validate';
import { placedScores } from '@/lib/score/place';
import type { StoredScore } from '@/types/score';

interface ImportPayload {
  version: number;
  run: {
    id: string;
    name: string;
    started_at: number;
    finished_at: number | null;
    status: 'completed' | 'error' | 'cancelled';
    total_cost: number | null;
    node_count: number | null;
    workflow: { nodes: unknown[]; edges: unknown[] };
  };
  outputs: Array<{
    node_id: string;
    node_name: string | null;
    output: string | null;
  }>;
  batch?: StoredBatch;
  compare?: { lanes: CompareLane[] };
  ratings?: Rating[];
  scores?: StoredScore[];
}

export async function POST(req: NextRequest) {
  const blocked = demoBlocked();
  if (blocked) return blocked;
  let payload: ImportPayload;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (payload.version !== 1 || !payload.run?.id || !payload.run?.name) {
    return NextResponse.json({ error: 'Invalid export format' }, { status: 400 });
  }

  if (payload.batch !== undefined && !isStoredBatch(payload.batch)) {
    return NextResponse.json({ error: 'Invalid batch in the export' }, { status: 400 });
  }

  if (payload.compare !== undefined && !isCompareLanes(payload.compare?.lanes)) {
    return NextResponse.json({ error: 'Invalid compare lanes in the export' }, { status: 400 });
  }

  const shapeError = runShapeError(payload);
  if (shapeError) {
    return NextResponse.json({ error: shapeError }, { status: 400 });
  }

  const lanes = payload.compare?.lanes ?? null;
  const ratings: unknown = payload.ratings ?? [];
  if (
    !isRatings(ratings)
    || !ratings.every((r) => r.runId === payload.run.id && laneAllowed(lanes, r.lane))
    || new Set(ratings.map((r) => r.lane)).size !== ratings.length
  ) {
    return NextResponse.json({ error: 'Invalid ratings in the export' }, { status: 400 });
  }

  // An export has them all at the top, each with its lane and row. One on a lane or a row is taken too
  const listed: unknown = payload.scores ?? [];
  if (!isStoredScores(listed)) {
    return NextResponse.json({ error: 'Invalid scores in the export' }, { status: 400 });
  }
  const scores: StoredScore[] = [...listed, ...placedScores({ lanes, rows: payload.batch?.rows })];
  if (scoresError(scores, {
    lanes: lanes ? lanes.map((lane) => lane.index) : null,
    rows: payload.batch ? payload.batch.rows.map((row) => row.index) : null,
  })) {
    return NextResponse.json({ error: 'Invalid scores in the export' }, { status: 400 });
  }

  const run: RunRow = {
    id: payload.run.id,
    name: payload.run.name,
    started_at: payload.run.started_at,
    finished_at: payload.run.finished_at ?? null,
    status: payload.run.status,
    total_cost: payload.run.total_cost ?? null,
    node_count: payload.run.node_count ?? null,
    workflow: JSON.stringify(payload.run.workflow),
  };

  const outputs: Omit<RunOutputRow, 'run_id'>[] = (payload.outputs ?? []).map((o) => ({
    id: crypto.randomUUID(),
    node_id: o.node_id,
    node_name: o.node_name ?? null,
    output: o.output ?? null,
  }));

  try {
    const db = getDb();
    db.transaction(() => {
      insertRun(db, run, outputs);
      if (payload.batch) {
        insertBatch(db, run.id, payload.batch.columns, payload.batch.resultColumns);
        for (const row of payload.batch.rows) upsertBatchRow(db, run.id, row);
      }
      if (lanes) insertLanes(db, run.id, lanes);
      importRatings(db, ratings, { overwrite: true });
      insertScores(db, run.id, scores);
    })();
    return NextResponse.json({ id: run.id }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // A rating id that another rating has: the file is wrong, not the run
    if (msg.includes('UNIQUE constraint failed: ratings.')) {
      return NextResponse.json({ error: 'Invalid ratings in the export' }, { status: 400 });
    }
    if (msg.includes('UNIQUE constraint')) {
      return NextResponse.json({ error: 'A run with this ID already exists' }, { status: 409 });
    }
    console.error('[POST /api/runs/import]', err);
    return NextResponse.json({ error: 'Failed to import run' }, { status: 500 });
  }
}
