import type Database from 'better-sqlite3';
import type { ResultColumn, RowResult } from '@/lib/batch/types';

export interface StoredBatch {
  columns: string[];
  resultColumns: ResultColumn[];
  rows: RowResult[];
}

/** Marks a saved run as a batch and keeps its table headers */
export function insertBatch(db: Database.Database, runId: string, columns: string[], resultColumns: ResultColumn[]): void {
  db.prepare('INSERT INTO batches (run_id, columns, result_columns) VALUES (?, ?, ?)')
    .run(runId, JSON.stringify(columns), JSON.stringify(resultColumns));
}

/**
 * Saves a row and keeps the run's cost at what its rows have cost, in case it never ends.
 * The row's scores are not written here: they live in the `scores` table
 */
export function upsertBatchRow(db: Database.Database, runId: string, { scores: _scores, ...row }: RowResult): void {
  db.prepare('INSERT OR REPLACE INTO batch_rows (run_id, row_index, data) VALUES (?, ?, ?)')
    .run(runId, row.index, JSON.stringify(row));
  db.prepare(`
    UPDATE runs SET total_cost = (SELECT SUM(json_extract(data, '$.costUsd')) FROM batch_rows WHERE run_id = @id)
    WHERE id = @id
  `).run({ id: runId });
}

export function getBatch(db: Database.Database, runId: string): StoredBatch | null {
  const batch = db.prepare<[string], { columns: string; result_columns: string }>(
    'SELECT columns, result_columns FROM batches WHERE run_id = ?'
  ).get(runId);
  if (!batch) return null;
  const rows = db.prepare<[string], { data: string }>(
    'SELECT data FROM batch_rows WHERE run_id = ? ORDER BY row_index'
  ).all(runId);
  return {
    columns: JSON.parse(batch.columns),
    resultColumns: JSON.parse(batch.result_columns),
    rows: rows.map((r) => JSON.parse(r.data)),
  };
}
