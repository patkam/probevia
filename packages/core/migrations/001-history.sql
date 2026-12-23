CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  folder TEXT NOT NULL UNIQUE,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  environment TEXT,
  browsers TEXT NOT NULL,
  source TEXT,
  status TEXT NOT NULL,
  stopped INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  git_branch TEXT,
  git_commit TEXT
) STRICT;

CREATE INDEX runs_by_time ON runs (started_at DESC);

CREATE TABLE test_results (
  id INTEGER PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  file TEXT NOT NULL,
  name TEXT NOT NULL,
  row_number INTEGER,
  browser TEXT NOT NULL,
  browser_version TEXT,
  status TEXT NOT NULL,
  stopped INTEGER NOT NULL,
  flaky INTEGER NOT NULL,
  retries INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  error TEXT,
  video TEXT,
  har TEXT
) STRICT;

CREATE INDEX test_results_by_run ON test_results (run_id, position);
CREATE INDEX test_results_by_test ON test_results (file, name, started_at DESC);
CREATE INDEX test_results_by_time ON test_results (started_at);

CREATE TABLE step_results (
  test_id INTEGER NOT NULL REFERENCES test_results (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT,
  phase TEXT,
  status TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  error TEXT,
  screenshot TEXT,
  PRIMARY KEY (test_id, position)
) STRICT, WITHOUT ROWID;
