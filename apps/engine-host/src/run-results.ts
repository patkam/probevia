import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import {
  openRun as openStoredRun,
  ProbeviaError,
  readConfig,
  testHistory,
} from "@probevia/core";
import type { MethodResults, ParamsOf, RunResults } from "@probevia/protocol";
import type { FileShare } from "./file-share.js";
import { configOf, resultsDirOf } from "./projects.js";

const resultsDirIn = async (path: string) =>
  resultsDirOf(path, await readConfig(configOf(path)));

export async function openRun(
  { path, runId }: ParamsOf<"run.results">,
  files: FileShare,
): Promise<RunResults> {
  const resultsDir = await resultsDirIn(path);
  const { results, dir: folder } = await openStoredRun(resultsDir, runId);
  return {
    results,
    folder,
    files: files.share(folder),
    reportFile: join(folder, "report.html"),
  };
}

export async function saveHar({
  path,
  runId,
  har,
  to,
}: ParamsOf<"run.saveHar">): Promise<null> {
  const resultsDir = await resultsDirIn(path);
  const { results, dir } = await openStoredRun(resultsDir, runId);
  if (!results.tests.some(({ network }) => network?.har === har)) {
    throw new ProbeviaError({ message: `ไม่พบไฟล์ ${har}` });
  }
  const from = join(dir, har);
  if (from !== to) await copyFile(from, to);
  return null;
}

export async function readHistory({
  path,
  limit,
  ...test
}: ParamsOf<"test.history">): Promise<MethodResults["test.history"]> {
  return testHistory(await resultsDirIn(path), test, limit);
}
