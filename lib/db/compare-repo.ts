import type Database from 'better-sqlite3';
import type { CompareLane } from '@/types/compare-run';
import { laneMode } from '@/lib/compare/validate';

export function insertLanes(db: Database.Database, runId: string, lanes: CompareLane[]): void {
  const stmt = db.prepare('INSERT INTO compare_lanes (run_id, lane_index, model, preferred, data) VALUES (?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const { preferred, ...lane } of lanes) {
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
