import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import {
  deleteRuns,
  type ExportProgress,
  exportMedia,
  exportReport,
  openRun as openStoredRun,
  ProbeviaError,
  testHistory,
} from "@probevia/core";
import type {
  EngineEvent,
  MethodResults,
  ParamsOf,
  RunResults,
} from "@probevia/protocol";
import type { FileShare } from "./file-share.js";
import { resultsDirIn } from "./projects.js";

type Send = (event: EngineEvent) => void;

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

const progressTo =
  (to: string, send: Send): ExportProgress =>
  (done, total) =>
    send({ type: "exportProgress", to, done, total });

export async function saveReport(
  { path, runId, to }: ParamsOf<"run.export">,
  send: Send,
): Promise<null> {
  const resultsDir = await resultsDirIn(path);
  await exportReport(resultsDir, runId, to, progressTo(to, send));
  return null;
}

export async function saveMedia(
  { path, runId, test, media, to }: ParamsOf<"media.export">,
  send: Send,
): Promise<null> {
  const resultsDir = await resultsDirIn(path);
  const progress = progressTo(to, send);
  await exportMedia(resultsDir, { runId, test }, media, to, progress);
  return null;
}

export async function removeRuns({
  path,
  before,
}: ParamsOf<"runs.delete">): Promise<{ deleted: number }> {
  return {
    deleted: await deleteRuns(await resultsDirIn(path), { to: before }),
  };
}
