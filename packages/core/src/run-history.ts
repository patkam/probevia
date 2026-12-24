import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import {
  type Browser,
  type Results,
  type RunSource,
  resultsSchema,
  type TestReport,
} from "@probevia/schema";
import { ProbeviaError } from "./diagnostics.js";
import { isYamlTest } from "./discover.js";
import { inTransaction, openHistory } from "./history-database.js";
import { importRuns } from "./import-runs.js";
import { runFolderName } from "./run-folder.js";

type Status = TestReport["status"];

export async function withHistory<Value>(
  resultsDir: string,
  action: (database: DatabaseSync) => Value,
): Promise<Value> {
  const database = await openHistory(resultsDir);
  try {
    await importRuns(database, resultsDir);
    return action(database);
  } finally {
    database.close();
  }
}

export async function recordRuns(resultsDir: string): Promise<void> {
  try {
    await withHistory(resultsDir, () => {});
  } catch (error) {
    const { message } = error as Error;
    throw new ProbeviaError({
      message: `บันทึกประวัติการ run ไม่ได้: ${message}`,
    });
  }
}

export async function rebuildHistory(resultsDir: string): Promise<number> {
  const database = await openHistory(resultsDir, { check: true });
  try {
    inTransaction(database, () => database.exec("DELETE FROM runs"));
    await importRuns(database, resultsDir);
    const row = database.prepare("SELECT count(*) AS count FROM runs").get();
    return Number(row?.count);
  } finally {
    database.close();
  }
}

export interface OpenedRun {
  dir: string;
  results: Results;
}

async function folderOf(resultsDir: string, runId: string): Promise<string> {
  if (runFolderName.test(runId)) return runId;
  const row = await withHistory(resultsDir, (database) =>
    database.prepare("SELECT folder FROM runs WHERE id = ?").get(runId),
  );
  if (row) return String(row.folder);
  throw new ProbeviaError({ message: `ไม่พบผลของการ run "${runId}"` });
}

export async function openRun(
  resultsDir: string,
  runId: string,
): Promise<OpenedRun> {
  const dir = join(resultsDir, await folderOf(resultsDir, runId));
  const file = join(dir, "results.json");
  const text = await readFile(file, "utf8").catch(() => {
    throw new ProbeviaError({ message: `ไม่พบผลของการ run "${runId}"` });
  });
  try {
    return { dir, results: resultsSchema.parse(JSON.parse(text)) };
  } catch {
    throw new ProbeviaError({ file, message: "อ่านผลของการ run นี้ไม่ได้" });
  }
}

export interface RunFilters {
  status?: Status | "stopped" | undefined;
  environment?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface StoredRun {
  id: string;
  dir: string;
  startedAt: string;
  durationMs: number;
  status: Status;
  stopped: boolean;
  environment?: string;
  browsers: Browser[];
  source?: RunSource;
  passed: number;
  failed: number;
  tests: string[];
}

export interface RunPage {
  runs: StoredRun[];
  total: number;
  environments: string[];
}

function whereOf({ status, environment, from, to }: RunFilters) {
  const conditions = ["1"];
  const values: SQLInputValue[] = [];
  const add = (condition: string, ...given: SQLInputValue[]) => {
    conditions.push(condition);
    values.push(...given);
  };
  if (status === "stopped") add("stopped = 1");
  else if (status !== undefined) add("stopped = 0 AND status = ?", status);
  if (environment !== undefined) add("environment = ?", environment);
  if (from !== undefined) add("started_at >= ?", from);
  if (to !== undefined) add("started_at < ?", to);
  return { where: conditions.join(" AND "), values };
}

export function listRuns(
  resultsDir: string,
  filters: RunFilters,
  { limit, offset = 0 }: { limit: number; offset?: number },
): Promise<RunPage> {
  const { where, values } = whereOf(filters);
  return withHistory(resultsDir, (database) => {
    const names = database.prepare(
      "SELECT name FROM test_results WHERE run_id = ? GROUP BY name ORDER BY min(position)",
    );
    const count = database
      .prepare(`SELECT count(*) AS total FROM runs WHERE ${where}`)
      .get(...values);
    const rows = database
      .prepare(
        `SELECT * FROM runs WHERE ${where}
         ORDER BY started_at DESC, folder DESC LIMIT ? OFFSET ?`,
      )
      .all(...values, limit, offset);
    return {
      total: Number(count?.total),
      environments: database
        .prepare(
          "SELECT DISTINCT environment FROM runs WHERE environment IS NOT NULL ORDER BY environment",
        )
        .all()
        .map((row) => String(row.environment)),
      runs: rows.map((row) => ({
        id: String(row.id),
        dir: join(resultsDir, String(row.folder)),
        startedAt: String(row.started_at),
        durationMs: Number(row.duration_ms),
        status: row.status as Status,
        stopped: row.stopped === 1,
        ...(row.environment === null
          ? {}
          : { environment: String(row.environment) }),
        browsers: JSON.parse(String(row.browsers)),
        ...(row.source === null ? {} : { source: row.source as RunSource }),
        passed: Number(row.passed),
        failed: Number(row.failed),
        tests: names.all(String(row.id)).map(({ name }) => String(name)),
      })),
    };
  });
}

export async function deleteRuns(
  resultsDir: string,
  filters: RunFilters,
): Promise<number> {
  const { where, values } = whereOf(filters);
  const folders = await withHistory(resultsDir, (database) =>
    database
      .prepare(`SELECT folder FROM runs WHERE ${where}`)
      .all(...values)
      .map(({ folder }) => String(folder)),
  );
  for (const folder of folders) {
    await rm(join(resultsDir, folder), {
      recursive: true,
      force: true,
      maxRetries: 3,
    });
  }
  await recordRuns(resultsDir);
  return folders.length;
}

export interface LastResult {
  status: Status;
  runId: string;
  startedAt: string;
}

export interface TestIdentity {
  file: string;
  name: string;
}

export const identityColumn =
  "CASE WHEN file LIKE '%.probe.yaml' THEN '' ELSE name END";

export const identityOf = ({ file, name }: TestIdentity): string =>
  isYamlTest(file) ? "" : name;

export interface TestInRun extends TestIdentity {
  browser: Browser;
  row?: number | undefined;
}

export interface TestRun extends LastResult {
  stopped: boolean;
}

export function testHistory(
  resultsDir: string,
  { browser, row, ...test }: TestInRun,
  limit: number,
): Promise<TestRun[]> {
  return withHistory(resultsDir, (database) =>
    database
      .prepare(
        `SELECT t.run_id, t.status, t.started_at, t.stopped
         FROM test_results t JOIN runs r ON r.id = t.run_id
         WHERE t.file = ? AND ${identityColumn} = ? AND t.browser = ?
           AND t.row_number IS ?
         GROUP BY t.run_id
         ORDER BY r.started_at DESC, r.folder DESC LIMIT ?`,
      )
      .all(test.file, identityOf(test), browser, row ?? null, limit)
      .map((found) => ({
        runId: String(found.run_id),
        status: found.status as Status,
        startedAt: String(found.started_at),
        stopped: found.stopped === 1,
      })),
  );
}

export interface NamedResult extends LastResult, TestIdentity {}

export async function listLastResults(
  resultsDir: string,
): Promise<NamedResult[]> {
  const rows = await withHistory(resultsDir, (database) =>
    database
      .prepare(
        `SELECT * FROM (
           SELECT t.file, t.name, t.run_id, min(t.status) AS status,
             t.started_at,
             row_number() OVER (
               PARTITION BY t.file, ${identityColumn}
               ORDER BY r.started_at DESC, r.folder DESC
             ) AS age
           FROM test_results t JOIN runs r ON r.id = t.run_id
           WHERE t.stopped = 0
           GROUP BY t.file, ${identityColumn}, t.run_id
         ) WHERE age = 1`,
      )
      .all(),
  );
  return rows.map((row) => ({
    file: String(row.file),
    name: String(row.name),
    status: row.status as Status,
    runId: String(row.run_id),
    startedAt: String(row.started_at),
  }));
}

const keyOf = (test: TestIdentity) =>
  JSON.stringify([test.file, identityOf(test)]);

export async function lastResults(
  resultsDir: string,
): Promise<(file: string, name: string) => LastResult | undefined> {
  const results = await listLastResults(resultsDir);
  const found = new Map(
    results.map(({ file, name, ...last }) => [keyOf({ file, name }), last]),
  );
  return (file, name) => found.get(keyOf({ file, name }));
}
