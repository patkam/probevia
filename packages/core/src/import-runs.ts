import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  type Results,
  resultsSchema,
  type StepReport,
  type TestReport,
} from "@probevia/schema";
import { inTransaction } from "./history-database.js";
import { runFolderName } from "./run-folder.js";

interface FoundRun {
  folder: string;
  results: Results;
}

const flag = (value: boolean | undefined) => Number(value ?? false);

async function readRun(
  resultsDir: string,
  folder: string,
): Promise<FoundRun | undefined> {
  try {
    const file = join(resultsDir, folder, "results.json");
    const results = resultsSchema.parse(
      JSON.parse(await readFile(file, "utf8")),
    );
    return { folder, results };
  } catch {
    return undefined;
  }
}

function screenshotOf({ screenshots }: StepReport): string | null {
  return screenshots.at(-1)?.path ?? null;
}

function insertTest(
  database: DatabaseSync,
  runId: string,
  position: number,
  test: TestReport,
): void {
  const { lastInsertRowid } = database
    .prepare(
      `INSERT INTO test_results (run_id, position, file, name, row_number,
         browser, browser_version, status, stopped, flaky, retries, started_at,
         duration_ms, error, video, har)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      runId,
      position,
      test.file,
      test.name,
      test.row?.number ?? null,
      test.browser,
      test.browserVersion ?? null,
      test.status,
      flag(test.stopped),
      flag(test.flaky),
      (test.attempts?.length ?? 1) - 1,
      test.startedAt,
      Math.round(test.durationMs),
      test.error ?? null,
      test.video?.path ?? null,
      test.network?.har ?? null,
    );
  const insertUse = database.prepare("INSERT INTO pool_uses VALUES (?, ?, ?)");
  for (const { pool, values } of test.pools ?? []) {
    insertUse.run(lastInsertRowid, pool, JSON.stringify(values));
  }
  const insertStep = database.prepare(
    `INSERT INTO step_results (test_id, position, kind, phase, status,
       duration_ms, error, screenshot)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [index, step] of test.steps.entries()) {
    insertStep.run(
      lastInsertRowid,
      index + 1,
      Object.keys(step.step ?? {})[0] ?? null,
      step.phase ?? null,
      step.status,
      Math.round(step.durationMs),
      step.error ?? null,
      screenshotOf(step),
    );
  }
}

function insertRun(
  database: DatabaseSync,
  { folder, results }: FoundRun,
): void {
  const { id, tests, startedAt, durationMs, git } = results;
  const passed = tests.filter(({ status }) => status === "passed").length;
  const finishedAt = new Date(Date.parse(startedAt) + durationMs);
  const { changes } = database
    .prepare(
      `INSERT OR IGNORE INTO runs (id, folder, started_at, finished_at,
         duration_ms, environment, browsers, source, status, stopped, passed,
         failed, git_branch, git_commit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      folder,
      startedAt,
      finishedAt.toISOString(),
      Math.round(durationMs),
      results.environment ?? null,
      JSON.stringify([...new Set(tests.map(({ browser }) => browser))]),
      results.source ?? null,
      results.status,
      flag(results.stopped),
      passed,
      tests.length - passed,
      git?.branch ?? null,
      git?.commit ?? null,
    );
  if (changes === 0) return;
  for (const [index, test] of tests.entries()) {
    insertTest(database, id, index + 1, test);
  }
}

const readAtOnce = 20;

export async function importRuns(
  database: DatabaseSync,
  resultsDir: string,
): Promise<void> {
  const known = new Set(
    database
      .prepare("SELECT folder FROM runs")
      .all()
      .map(({ folder }) => String(folder)),
  );
  const names = await readdir(resultsDir).catch(() => []);
  const folders = names.filter((name) => runFolderName.test(name));
  const present = new Set(folders);
  const gone = [...known].filter((folder) => !present.has(folder));
  if (gone.length > 0) {
    inTransaction(database, () => {
      const remove = database.prepare("DELETE FROM runs WHERE folder = ?");
      for (const folder of gone) remove.run(folder);
    });
  }
  const added = folders.filter((folder) => !known.has(folder));
  while (added.length > 0) {
    const part = added.splice(0, readAtOnce);
    const found = await Promise.all(
      part.map((folder) => readRun(resultsDir, folder)),
    );
    const readable = found.filter((run) => run !== undefined);
    if (readable.length === 0) continue;
    inTransaction(database, () => {
      for (const run of readable) insertRun(database, run);
    });
  }
}
