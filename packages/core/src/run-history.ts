import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Browser,
  type Results,
  resultsSchema,
  type TestReport,
} from "@probevia/schema";
import { ProbeviaError } from "./diagnostics.js";
import { runFolderName } from "./run-folder.js";

const longestHistory = 50;

export interface LastResult {
  status: TestReport["status"];
  runId: string;
  startedAt: string;
}

export interface TestIdentity {
  file: string;
  name: string;
}

export async function listRunIds(resultsDir: string): Promise<string[]> {
  const names = await readdir(resultsDir).catch(() => []);
  return names
    .filter((name) => runFolderName.test(name))
    .sort()
    .reverse();
}

export async function readResults(
  resultsDir: string,
  runId: string,
): Promise<Results> {
  if (!runFolderName.test(runId)) {
    throw new ProbeviaError({ message: `"${runId}" ไม่ใช่ id ของการ run` });
  }
  const file = join(resultsDir, runId, "results.json");
  const text = await readFile(file, "utf8").catch(() => {
    throw new ProbeviaError({ message: `ไม่พบผลของการ run "${runId}"` });
  });
  try {
    return resultsSchema.parse(JSON.parse(text));
  } catch {
    throw new ProbeviaError({ file, message: "อ่านผลของการ run นี้ไม่ได้" });
  }
}

export interface TestRun extends LastResult {
  stopped: boolean;
}

export async function testHistory(
  resultsDir: string,
  { file, name, browser }: TestIdentity & { browser: Browser },
  limit: number,
): Promise<TestRun[]> {
  const found: TestRun[] = [];
  const ids = await listRunIds(resultsDir);
  for (const runId of ids.slice(0, longestHistory)) {
    if (found.length === limit) break;
    const results = await readResults(resultsDir, runId).catch(() => undefined);
    const test = results?.tests.find(
      (item) =>
        item.file === file && item.name === name && item.browser === browser,
    );
    if (!test) continue;
    const { status, startedAt, stopped = false } = test;
    found.push({ runId, status, startedAt, stopped });
  }
  return found;
}

const keyOf = ({ file, name }: TestIdentity) => JSON.stringify([file, name]);

export async function lastResults(
  resultsDir: string,
  tests: readonly TestIdentity[],
): Promise<(file: string, name: string) => LastResult | undefined> {
  const wanted = new Set(tests.map(keyOf));
  const found = new Map<string, LastResult>();
  const ids = await listRunIds(resultsDir);
  for (const runId of ids.slice(0, longestHistory)) {
    if ([...wanted].every((key) => found.has(key))) break;
    const results = await readResults(resultsDir, runId).catch(() => undefined);
    const inRun = new Map<string, LastResult>();
    for (const test of results?.tests ?? []) {
      if (test.stopped) continue;
      const { file, name, status, startedAt } = test;
      const key = keyOf({ file, name });
      if (inRun.get(key)?.status !== "failed") {
        inRun.set(key, { status, runId, startedAt });
      }
    }
    for (const [key, result] of inRun) {
      if (!found.has(key)) found.set(key, result);
    }
  }
  return (file, name) => found.get(keyOf({ file, name }));
}
