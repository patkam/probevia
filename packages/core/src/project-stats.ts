import type { DatabaseSync } from "node:sqlite";
import { withHistory } from "./run-history.js";

export interface DayStats {
  day: string;
  passed: number;
  failed: number;
}

export interface TestStats {
  file: string;
  name: string;
  failing: boolean;
  flaky: boolean;
  runs: number;
  failures: number;
  error?: string;
}

export interface ProjectStats {
  runs: number;
  passed: number;
  failed: number;
  averageMs?: number;
  days: DayStats[];
  tests: TestStats[];
}

const changesToBeFlaky = 2;

function readDays(database: DatabaseSync, from: string): DayStats[] {
  return database
    .prepare(
      `SELECT date(started_at, 'localtime') AS day,
         sum(status = 'passed') AS passed, sum(status = 'failed') AS failed
       FROM test_results
       WHERE started_at >= ? AND stopped = 0
       GROUP BY day ORDER BY day`,
    )
    .all(from)
    .map(({ day, passed, failed }) => ({
      day: String(day),
      passed: Number(passed),
      failed: Number(failed),
    }));
}

function readTests(database: DatabaseSync, from: string): TestStats[] {
  return database
    .prepare(
      `WITH ordered AS (
         SELECT file, name, status, flaky, error,
           lag(status) OVER same_test AS before,
           row_number() OVER (
             PARTITION BY file, name, browser, row_number
             ORDER BY started_at DESC, id DESC
           ) AS age
         FROM test_results
         WHERE started_at >= ? AND stopped = 0
         WINDOW same_test AS (
           PARTITION BY file, name, browser, row_number
           ORDER BY started_at, id
         )
       )
       SELECT file, name, count(*) AS runs,
         sum(status = 'failed') AS failures,
         max(age = 1 AND status = 'failed') AS failing,
         max(flaky) = 1
           OR sum(before IS NOT NULL AND before <> status) >= ? AS flaky,
         max(CASE WHEN age = 1 THEN error END) AS error
       FROM ordered GROUP BY file, name ORDER BY file, name`,
    )
    .all(from, changesToBeFlaky)
    .map(({ file, name, runs, failures, failing, flaky, error }) => ({
      file: String(file),
      name: String(name),
      runs: Number(runs),
      failures: Number(failures),
      failing: failing === 1,
      flaky: flaky === 1,
      ...(error === null ? {} : { error: String(error) }),
    }));
}

export function readProjectStats(
  resultsDir: string,
  from: Date,
): Promise<ProjectStats> {
  const since = from.toISOString();
  return withHistory(resultsDir, (database) => {
    const totals = database
      .prepare(
        `SELECT count(*) AS runs,
           avg(CASE WHEN stopped = 0 THEN duration_ms END) AS average
         FROM runs WHERE started_at >= ?`,
      )
      .get(since);
    const days = readDays(database, since);
    const sum = (key: "passed" | "failed") =>
      days.reduce((total, day) => total + day[key], 0);
    return {
      runs: Number(totals?.runs),
      passed: sum("passed"),
      failed: sum("failed"),
      ...(totals?.average == null
        ? {}
        : { averageMs: Math.round(Number(totals.average)) }),
      days,
      tests: readTests(database, since),
    };
  });
}
