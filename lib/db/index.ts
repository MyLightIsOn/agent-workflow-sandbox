import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { isDemo } from '@/lib/demo';

let _db: Database.Database | null = null;

/** Run schema migrations on a Database instance. Exported for test use. */
export function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      started_at  INTEGER NOT NULL,
      finished_at INTEGER,
      status      TEXT NOT NULL,
      workflow    TEXT NOT NULL,
      total_cost  REAL,
      node_count  INTEGER
    );
    CREATE TABLE IF NOT EXISTS run_outputs (
      id        TEXT PRIMARY KEY,
      run_id    TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      node_id   TEXT NOT NULL,
      node_name TEXT,
      output    TEXT
    );
    CREATE TABLE IF NOT EXISTS templates (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT,
      created_at  INTEGER NOT NULL,
      node_count  INTEGER NOT NULL,
      node_types  TEXT NOT NULL,
      workflow    TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS batches (
      run_id         TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
      columns        TEXT NOT NULL,
      result_columns TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS batch_rows (
      run_id    TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      row_index INTEGER NOT NULL,
      data      TEXT NOT NULL,
      PRIMARY KEY (run_id, row_index)
    );
    CREATE TABLE IF NOT EXISTS compare_lanes (
      run_id     TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      lane_index INTEGER NOT NULL,
      model      TEXT NOT NULL,
      preferred  INTEGER NOT NULL DEFAULT 0,
      data       TEXT NOT NULL,              -- the CompareLane as JSON, without \`preferred\`
      PRIMARY KEY (run_id, lane_index)
    );
    CREATE TABLE IF NOT EXISTS ratings (
      id         TEXT PRIMARY KEY,
      run_id     TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      lane       INTEGER NOT NULL DEFAULT -1,
      thumbs     INTEGER,
      rating     INTEGER,
      notes      TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (run_id, lane)
    );
    CREATE TABLE IF NOT EXISTS scores (
      run_id    TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      lane      INTEGER NOT NULL DEFAULT -1,    -- -1 when the run is not a compare run
      row_index INTEGER NOT NULL DEFAULT -1,    -- -1 when the run is not a batch
      node_id   TEXT NOT NULL,
      node_name TEXT NOT NULL,
      mode      TEXT NOT NULL,                  -- 'judge' or 'rules'
      scale     TEXT NOT NULL,                  -- 'pass-fail' or '1-5'
      value     INTEGER NOT NULL,
      passed    INTEGER NOT NULL,
      reason    TEXT NOT NULL DEFAULT '',
      model     TEXT,
      mock      INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (run_id, lane, row_index, node_id)
    );
    CREATE INDEX IF NOT EXISTS idx_runs_started_at ON runs(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_run_outputs_run_id ON run_outputs(run_id);
    CREATE INDEX IF NOT EXISTS idx_templates_created_at ON templates(created_at DESC);
  `);
}

/**
 * Returns a singleton better-sqlite3 Database connected to data/runs.db.
 * Creates the file and runs migrations on first call.
 * Server-only — never import this in client components.
 */
export function getDb(): Database.Database {
  // The routes answer before they get here; this is the backstop
  if (isDemo()) throw new Error('There is no database in the demo');
  if (_db) return _db;

  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  _db = new Database(path.join(dataDir, 'runs.db'));
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  migrate(_db);
  return _db;
}
