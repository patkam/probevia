import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { ProbeviaError } from "./diagnostics.js";
import {
  type ExportedMedia,
  type MediaFile,
  mediaFilesOf,
} from "./file-names.js";
import { openRun, type TestInRun } from "./run-history.js";

export type ExportProgress = (done: number, total: number) => void;

const missing = (path: string) =>
  new ProbeviaError({ message: `ไม่พบไฟล์ ${path}` });

async function writeZip(
  dir: string,
  files: readonly MediaFile[],
  to: string,
  progress: ExportProgress,
): Promise<void> {
  const zip = new ZipFile();
  const unfinished = `${to}.part`;
  const output = createWriteStream(unfinished);
  const fail = (error: Error) => output.destroy(error);
  zip.on("error", fail);
  for (const [index, { path, name }] of files.entries()) {
    zip.addReadStreamLazy(name, (use) => {
      progress(index, files.length);
      const content = createReadStream(join(dir, path));
      content.on("error", fail);
      use(null, content);
    });
  }
  zip.end();
  try {
    await pipeline(zip.outputStream, output);
    await rename(unfinished, to);
  } catch (error) {
    await rm(unfinished, { force: true });
    throw error;
  }
  progress(files.length, files.length);
}

async function filesIn(dir: string, folder: string): Promise<MediaFile[]> {
  const entries = await readdir(join(dir, folder), {
    withFileTypes: true,
    recursive: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const inside = join(entry.parentPath, entry.name).slice(dir.length + 1);
      const path = inside.replaceAll("\\", "/");
      return { path, name: path };
    })
    .sort((one, other) => (one.path < other.path ? -1 : 1));
}

export async function exportReport(
  resultsDir: string,
  runId: string,
  to: string,
  progress: ExportProgress = () => {},
): Promise<void> {
  const { dir } = await openRun(resultsDir, runId);
  const report = "report.html";
  if (!(await stat(join(dir, report)).catch(() => undefined))) {
    throw missing(join(dir, report));
  }
  const assets = await filesIn(dir, "assets").catch(() => []);
  const files = [{ path: report, name: report }, ...assets];
  await writeZip(dir, files, to, progress);
}

export async function exportMedia(
  resultsDir: string,
  { runId, test }: { runId: string; test: TestInRun },
  media: ExportedMedia,
  to: string,
  progress: ExportProgress = () => {},
): Promise<void> {
  const { dir, results } = await openRun(resultsDir, runId);
  const found = results.tests.find(
    ({ file, name, browser, row }) =>
      file === test.file &&
      name === test.name &&
      browser === test.browser &&
      row?.number === test.row,
  );
  const files = found ? mediaFilesOf(found) : [];
  if (media.kind === "all") {
    const present = await Promise.all(
      files.map(({ path }) =>
        stat(join(dir, path)).then(
          () => true,
          () => false,
        ),
      ),
    );
    const kept = files.filter((_file, index) => present[index]);
    if (kept.length === 0) throw missing(join(dir, "assets"));
    await writeZip(dir, kept, to, progress);
    return;
  }
  const path = media.kind === "picture" ? media.path : found?.video?.path;
  if (path === undefined || !files.some((file) => file.path === path)) {
    throw missing(path ?? "video");
  }
  const from = join(dir, path);
  if (from === to) return;
  await copyFile(from, to).catch((error: NodeJS.ErrnoException) => {
    throw error.code === "ENOENT" ? missing(from) : error;
  });
}
