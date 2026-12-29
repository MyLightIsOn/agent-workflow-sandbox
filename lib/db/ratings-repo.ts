import type Database from 'better-sqlite3';
import type { Rating, RatingPatch } from '@/types/compare-run';

interface RatingRow {
  id: string;
  run_id: string;
  lane: number;
  thumbs: number | null;
  rating: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

const toRating = (row: RatingRow): Rating => ({
  id: row.id,
  runId: row.run_id,
  lane: row.lane,
  thumbs: row.thumbs === null ? null : row.thumbs === 1,
  rating: row.rating,
  notes: row.notes,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toRow = (r: Rating): RatingRow => ({
  id: r.id,
  run_id: r.runId,
  lane: r.lane,
  thumbs: r.thumbs === null ? null : Number(r.thumbs),
  rating: r.rating,
  notes: r.notes,
  created_at: r.createdAt,
  updated_at: r.updatedAt,
});

const INSERT = `INTO ratings (id, run_id, lane, thumbs, rating, notes, created_at, updated_at)
  VALUES (@id, @run_id, @lane, @thumbs, @rating, @notes, @created_at, @updated_at)`;

function getRating(db: Database.Database, runId: string, lane: number): Rating | null {
  const row = db.prepare<[string, number], RatingRow>('SELECT * FROM ratings WHERE run_id = ? AND lane = ?')
    .get(runId, lane);
  return row ? toRating(row) : null;
}

/** Changes the rating of a run or one of its lanes. What the patch leaves out stays; null clears */
export function upsertRating(db: Database.Database, runId: string, lane: number, patch: RatingPatch): Rating {
  const now = new Date().toISOString();
  const old = getRating(db, runId, lane)
    ?? { id: crypto.randomUUID(), runId, lane, thumbs: null, rating: null, notes: '', createdAt: now, updatedAt: now };
  const next: Rating = {
    ...old,
    thumbs: patch.thumbs === undefined ? old.thumbs : patch.thumbs,
    rating: patch.rating === undefined ? old.rating : patch.rating,
    notes: patch.notes === undefined ? old.notes : patch.notes,
    updatedAt: now,
  };
  db.prepare(`INSERT OR REPLACE ${INSERT}`).run(toRow(next));
  return next;
}

export function getRatings(db: Database.Database, runId: string): Rating[] {
  return db.prepare<[string], RatingRow>('SELECT * FROM ratings WHERE run_id = ? ORDER BY lane')
    .all(runId)
    .map(toRating);
}

/** Every rating, with the model of its lane (null for a whole-run rating) */
export function listRatings(db: Database.Database): (Rating & { model: string | null })[] {
  return db.prepare<[], RatingRow & { model: string | null }>(`
    SELECT ratings.*, compare_lanes.model
    FROM ratings
    LEFT JOIN compare_lanes
      ON compare_lanes.run_id = ratings.run_id AND compare_lanes.lane_index = ratings.lane
    ORDER BY ratings.created_at, ratings.run_id, ratings.lane
  `).all().map((row) => ({ ...toRating(row), model: row.model }));
}

/**
 * Adds ratings from a file, which the caller has checked (`isRatings`). Those for runs that are not here are
 * skipped, as are rated ones unless overwriting. Overwriting throws on the id of another run's or lane's rating
 */
export function importRatings(
  db: Database.Database,
  ratings: Rating[],
  opts: { overwrite?: boolean } = {},
): { imported: number; skipped: number } {
  const hasRun = db.prepare('SELECT 1 FROM runs WHERE id = ?');
  // Not OR REPLACE, which would delete whatever other rating has the same id
  const insert = db.prepare(opts.overwrite
    ? `INSERT ${INSERT} ON CONFLICT(run_id, lane) DO UPDATE SET
        id = excluded.id, thumbs = excluded.thumbs, rating = excluded.rating, notes = excluded.notes,
        created_at = excluded.created_at, updated_at = excluded.updated_at`
    : `INSERT OR IGNORE ${INSERT}`);
  return db.transaction(() => {
    let imported = 0;
    for (const rating of ratings) {
      if (hasRun.get(rating.runId)) imported += insert.run(toRow(rating)).changes;
    }
    return { imported, skipped: ratings.length - imported };
  })();
}
