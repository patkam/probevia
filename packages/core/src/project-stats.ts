import type { DatabaseSync } from "node:sqlite";
import type { Browser } from "@probevia/schema";
import { identityColumn, identityOf, withHistory } from "./run-history.js";
import { findWritten, type SurveyedTest, surveyTests } from "./survey-tests.js";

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
      `SELECT date(minute || ':00Z', 'localtime') AS day,
         sum(passed) AS passed, sum(failed) AS failed
       FROM (
         SELECT substr(started_at, 1, 16) AS minute,
           sum(status = 'passed') AS passed, sum(status = 'failed') AS failed
         FROM test_results
         WHERE started_at >= ? AND stopped = 0
         GROUP BY minute
       ) GROUP BY day ORDER BY day`,
    )
    .all(from)
    .map(({ day, passed, failed }) => ({
      day: String(day),
      passed: Number(passed),
      failed: Number(failed),
    }));
}

const failed = "1";

function readLatest(
  database: DatabaseSync,
  { browser, row_number, ...test }: TestRow,
): { id: number; failure: LastFailure } {
  const { id, run_id, error, step } = database
    .prepare(
      `SELECT id, run_id, error,
         (SELECT min(position) FROM step_results
          WHERE test_id = id AND status = 'failed') AS step
       FROM test_results
       WHERE file = ? AND ${identityColumn} = ? AND browser = ? AND row_number IS ?
         AND stopped = 0
       ORDER BY started_at DESC, id DESC LIMIT 1`,
    )
    .get(
      test.file,
      identityOf(test),
      browser,
      row_number,
    ) as unknown as LatestRow;
  return {
    id,
    failure: {
      runId: run_id,
      browser,
      ...(row_number === null ? {} : { row: row_number }),
      ...(step === null ? {} : { step }),
      ...(error === null ? {} : { error }),
    },
  };
}

interface TestRow {
  file: string;
  name: string;
  browser: Browser;
  row_number: number | null;
  latest: string;
  flaky: number;
  outcomes: string;
}

interface LatestRow {
  id: number;
  run_id: string;
  error: string | null;
  step: number | null;
}

const countChanges = (outcomes: string) =>
  [...outcomes].filter((outcome, index) => outcomes[index - 1] !== outcome)
    .length - 1;

function readTests(database: DatabaseSync, from: string): TestStats[] {
  const rows = database
    .prepare(
      `SELECT file, name, browser, row_number, max(started_at) AS latest,
         sum(flaky) > 0 AS flaky,
         group_concat(status = 'failed', '' ORDER BY started_at, id) AS outcomes
       FROM test_results
       WHERE started_at >= ? AND stopped = 0
       GROUP BY file, ${identityColumn}, browser, row_number
       ORDER BY file, name`,
    )
    .all(from) as unknown as TestRow[];
  const same = new Map<string, TestRow[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.file, identityOf(row)]);
    same.set(key, [...(same.get(key) ?? []), row]);
  }
  return [...same.values()].map((group) => {
    const outcomes = group.map((row) => row.outcomes);
    const [latest] = group
      .filter((row) => row.outcomes.endsWith(failed))
      .map((row) => readLatest(database, row))
      .sort((one, other) => other.id - one.id);
    const changes = outcomes.reduce((sum, text) => sum + countChanges(text), 0);
    const { file, name } = group.reduce((one, other) =>
      other.latest > one.latest ? other : one,
    );
    return {
      file,
      name,
      runs: outcomes.join("").length,
      failures: outcomes.join("").replaceAll("0", "").length,
      failing: latest !== undefined,
      flaky:
        group.some((row) => row.flaky === 1) || changes >= changesToBeFlaky,
      ...(latest ? { lastFailure: latest.failure } : {}),
    };
  });
}

function readStats(database: DatabaseSync, from: Date): ProjectStats {
  const since = from.toISOString();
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
}

export const readProjectStats = (
  resultsDir: string,
  from: Date,
): Promise<ProjectStats> =>
  withHistory(resultsDir, (database) => readStats(database, from));

export interface ProjectOverview extends ProjectStats {
  written: number;
  neverRun: { file: string; name: string }[];
}

export async function readOverview(
  root: string,
  resultsDir: string,
  from: Date,
): Promise<ProjectOverview> {
  const { tests: written, problems } = await surveyTests(root);
  return withHistory(resultsDir, (database) => {
    const stats = readStats(database, from);
    const namesIn = database.prepare(
      `SELECT DISTINCT name FROM test_results
       WHERE file = ? AND name = ifnull(?, name) AND stopped = 0`,
    );
    const everRan = (test: SurveyedTest) =>
      namesIn
        .all(
          test.file,
          test.namedInCode || test.written === "yaml" ? null : test.name,
        )
        .some(
          ({ name }) => findWritten(written, test.file, String(name)) === test,
        );
    return {
      ...stats,
      tests: stats.tests.flatMap((test) => {
        const found = findWritten(written, test.file, test.name);
        if (!found) return [];
        return found.namedInCode ? test : { ...test, name: found.name };
      }),
      written: written.length + new Set(problems.map(({ file }) => file)).size,
      neverRun: written
        .filter((test) => !everRan(test))
        .map(({ file, name }) => ({ file, name })),
    };
  });
}
