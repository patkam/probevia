import type { DatabaseSync } from "node:sqlite";
import type { Browser } from "@probevia/schema";
import { lastResults, withHistory } from "./run-history.js";
import { surveyTests } from "./survey-tests.js";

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
  lastFailure?: LastFailure;
}

export interface LastFailure {
  runId: string;
  browser: Browser;
  row?: number;
  step?: number;
  error?: string;
}

export interface ProjectStats {
  runs: number;
  passed: number;
  failed: number;
  averageMs?: number;
  averageTestMs?: number;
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

function readFailure(database: DatabaseSync, testId: number): LastFailure {
  const found = database
    .prepare(
      `SELECT run_id, browser, row_number, error,
         (SELECT min(position) FROM step_results
          WHERE test_id = id AND status = 'failed') AS step
       FROM test_results WHERE id = ?`,
    )
    .get(testId);
  const { run_id, browser, row_number, error, step } = found ?? {};
  return {
    runId: String(run_id),
    browser: browser as Browser,
    ...(row_number == null ? {} : { row: Number(row_number) }),
    ...(step == null ? {} : { step: Number(step) }),
    ...(error == null ? {} : { error: String(error) }),
  };
}

function readTests(database: DatabaseSync, from: string): TestStats[] {
  return database
    .prepare(
      `WITH ordered AS (
         SELECT id, file, name, status, flaky,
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
         max(CASE WHEN age = 1 AND status = 'failed' THEN id END) AS failure,
         max(flaky) = 1
           OR sum(before IS NOT NULL AND before <> status) >= ? AS flaky
       FROM ordered GROUP BY file, name ORDER BY file, name`,
    )
    .all(from, changesToBeFlaky)
    .map(({ file, name, runs, failures, failure, flaky }) => ({
      file: String(file),
      name: String(name),
      runs: Number(runs),
      failures: Number(failures),
      failing: failure !== null,
      flaky: flaky === 1,
      ...(failure === null
        ? {}
        : { lastFailure: readFailure(database, Number(failure)) }),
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
    const perTest = database
      .prepare(
        `SELECT avg(duration_ms) AS average
         FROM test_results WHERE started_at >= ? AND stopped = 0`,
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
      ...(perTest?.average == null
        ? {}
        : { averageTestMs: Math.round(Number(perTest.average)) }),
      days,
      tests: readTests(database, since),
    };
  });
}

export interface ProjectOverview extends ProjectStats {
  written: number;
  neverRun: { file: string; name: string }[];
}

export async function readOverview(
  root: string,
  resultsDir: string,
  from: Date,
): Promise<ProjectOverview> {
  const [{ tests: written, problems }, stats, last] = await Promise.all([
    surveyTests(root),
    readProjectStats(resultsDir, from),
    lastResults(resultsDir),
  ]);
  const isWritten = ({ file, name }: TestStats) =>
    written.some((test) => test.file === file && test.name === name);
  return {
    ...stats,
    tests: stats.tests.filter(isWritten),
    written: written.length + new Set(problems.map(({ file }) => file)).size,
    neverRun: written
      .filter(({ file, name }) => last(file, name) === undefined)
      .map(({ file, name }) => ({ file, name })),
  };
}
