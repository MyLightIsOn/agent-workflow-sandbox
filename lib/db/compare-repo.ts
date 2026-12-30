import type Database from 'better-sqlite3';
import type { CompareLane } from '@/types/compare-run';
import { laneMode } from '@/lib/compare/validate';
import type { Contest } from '@/lib/compare/wins';

/** A lane's scores are not written here: they live in the `scores` table */
export function insertLanes(db: Database.Database, runId: string, lanes: CompareLane[]): void {
  const stmt = db.prepare('INSERT INTO compare_lanes (run_id, lane_index, model, preferred, data) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const { preferred, scores: _scores, ...lane } of lanes) {
      stmt.run(runId, lane.index, lane.model, preferred ? 1 : 0, JSON.stringify(lane));
    }
  })();
}

/** The lanes of a compare run in lane order, or null when the run has none */
export function getLanes(db: Database.Database, runId: string): CompareLane[] | null {
  const rows = db.prepare<[string], { data: string; preferred: number }>(
    'SELECT data, preferred FROM compare_lanes WHERE run_id = ? ORDER BY lane_index'
  ).all(runId);
  if (rows.length === 0) return null;
  return rows.map((r) => {
    const { live, ...lane } = JSON.parse(r.data);
    return { ...lane, mode: laneMode({ mode: lane.mode, live }), preferred: r.preferred === 1 };
  });
}

/** Marks one lane as the preferred one, or none with null. False if the run has no such lane */
export function setPreferredLane(db: Database.Database, runId: string, lane: number | null): boolean {
  if (lane !== null) {
    const found = db.prepare('SELECT 1 FROM compare_lanes WHERE run_id = ? AND lane_index = ?').get(runId, lane);
    if (!found) return false;
  }
  // `IS` so that a null lane matches no row instead of giving null
  const result = db.prepare('UPDATE compare_lanes SET preferred = (lane_index IS ?) WHERE run_id = ?').run(lane, runId);
  return result.changes > 0;
}

/** Every saved compare run with its mode and the model and preferred mark of each lane, oldest first */
export function getContests(db: Database.Database): Contest[] {
  const rows = db.prepare<[], { run_id: string; started_at: number; model: string; preferred: number; mode: string | null; live: number | null }>(`
    SELECT compare_lanes.run_id, runs.started_at, compare_lanes.model, compare_lanes.preferred,
      json_extract(compare_lanes.data, '$.mode') AS mode,
      json_extract(compare_lanes.data, '$.live') AS live
    FROM compare_lanes JOIN runs ON runs.id = compare_lanes.run_id
    ORDER BY runs.started_at, compare_lanes.run_id, compare_lanes.lane_index
  `).all();
  const contests = new Map<string, Contest>();
  for (const row of rows) {
    const contest = contests.get(row.run_id)
      // json_extract gives a JSON true as 1
      ?? { startedAt: row.started_at, mode: laneMode({ mode: row.mode, live: row.live === 1 }), lanes: [] };
    contest.lanes.push({ model: row.model, preferred: row.preferred === 1 });
    contests.set(row.run_id, contest);
  }
  return [...contests.values()];
}
