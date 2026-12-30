import type Database from 'better-sqlite3';
import type { Score, ScoreScale, ScoreSummary, StoredScore } from '@/types/score';

interface ScoreRow {
  run_id: string;
  lane: number;
  row_index: number;
  node_id: string;
  node_name: string;
  mode: StoredScore['mode'];
  scale: ScoreScale;
  value: number;
  passed: number;
  reason: string;
  model: string | null;
  mock: number;
}

const toScore = (row: ScoreRow): StoredScore => ({
  nodeId: row.node_id,
  nodeName: row.node_name,
  mode: row.mode,
  scale: row.scale,
  value: row.value,
  passed: row.passed === 1,
  reason: row.reason,
  // Left out when unset, so a score reads back as it was saved
  ...(row.model !== null ? { model: row.model } : {}),
  ...(row.mock === 1 ? { mock: true } : {}),
  lane: row.lane,
  row: row.row_index,
});

/** Saves the scores of a run: one per scoring node, per lane of a compare run or row of a batch */
export function insertScores(db: Database.Database, runId: string, scores: StoredScore[]): void {
  const insert = db.prepare(`
    INSERT INTO scores (run_id, lane, row_index, node_id, node_name, mode, scale, value, passed, reason, model, mock)
    VALUES (@run_id, @lane, @row_index, @node_id, @node_name, @mode, @scale, @value, @passed, @reason, @model, @mock)
  `);
  for (const score of scores) {
    insert.run({
      run_id: runId,
      lane: score.lane,
      row_index: score.row,
      node_id: score.nodeId,
      node_name: score.nodeName,
      mode: score.mode,
      scale: score.scale,
      value: score.value,
      passed: Number(score.passed),
      reason: score.reason,
      model: score.model ?? null,
      mock: Number(score.mock ?? false),
    });
  }
}

/** The scores of one batch row, in place of any it had: a row can be saved more than once */
export function replaceRowScores(db: Database.Database, runId: string, rowIndex: number, scores: Score[]): void {
  db.prepare('DELETE FROM scores WHERE run_id = ? AND lane = -1 AND row_index = ?').run(runId, rowIndex);
  insertScores(db, runId, scores.map((score) => ({ ...score, lane: -1, row: rowIndex })));
}

/** A run's scores by lane, then row, then the order they were saved in */
export function getScores(db: Database.Database, runId: string): StoredScore[] {
  return db.prepare<[string], ScoreRow>('SELECT * FROM scores WHERE run_id = ? ORDER BY lane, row_index, rowid')
    .all(runId)
    .map(toScore);
}

/** The summary of each of these runs that has scores, over all its lanes and rows */
export function getScoreSummaries(db: Database.Database, runIds: string[]): Map<string, ScoreSummary> {
  const summaries = new Map<string, ScoreSummary>();
  if (runIds.length === 0) return summaries;
  const rows = db.prepare<string[], { run_id: string; count: number; passed: number; mock: number; scale: ScoreScale; value: number }>(`
    SELECT run_id, COUNT(*) AS count, SUM(passed) AS passed, MAX(mock) AS mock, MIN(scale) AS scale, MIN(value) AS value
    FROM scores WHERE run_id IN (${runIds.map(() => '?').join(', ')})
    GROUP BY run_id
  `).all(...runIds);
  for (const row of rows) {
    summaries.set(row.run_id, {
      count: row.count,
      passed: row.passed,
      mock: row.mock === 1,
      // With one row, the aggregates are that row's own values
      ...(row.count === 1 ? { only: { scale: row.scale, value: row.value, passed: row.passed === 1 } } : {}),
    });
  }
  return summaries;
}
