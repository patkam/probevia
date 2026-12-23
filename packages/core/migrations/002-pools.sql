CREATE TABLE pool_rows (
  environment TEXT NOT NULL,
  pool TEXT NOT NULL,
  row_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'available',
  run_id TEXT,
  test_file TEXT,
  test_name TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (environment, pool, row_key)
) STRICT, WITHOUT ROWID;

CREATE INDEX pool_rows_by_status
  ON pool_rows (environment, pool, status, removed, position);
CREATE INDEX pool_rows_by_run ON pool_rows (run_id);

CREATE TABLE pool_runs (
  run_id TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  pid INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE pool_uses (
  test_id INTEGER NOT NULL REFERENCES test_results (id) ON DELETE CASCADE,
  pool TEXT NOT NULL,
  row_values TEXT NOT NULL
) STRICT;

CREATE INDEX pool_uses_by_test ON pool_uses (test_id);
CREATE INDEX pool_uses_by_values ON pool_uses (pool, row_values);
