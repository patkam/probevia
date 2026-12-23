import { randomBytes } from "node:crypto";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

export const runFolderName = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const longestFileName = 80;

export interface RunFolder {
  id: string;
  dir: string;
}

function timestamp(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`;
  return `${day}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

export function safeFileName(name: string): string {
  const safe = [...name.replace(/[<>:"/\\|?*\p{Cc}]/gu, "-")]
    .slice(0, longestFileName)
    .join("");
  return safe.replace(/[. ]+$/, "") || "-";
}

export async function createRunFolder(
  resultsDir: string,
  startedAt: Date,
): Promise<RunFolder> {
  const id = `${timestamp(startedAt)}-${randomBytes(3).toString("hex")}`;
  const dir = join(resultsDir, id);
  await mkdir(dir, { recursive: true });
  return { id, dir };
}

export async function removeOldRuns(
  resultsDir: string,
  keepRuns: number,
  currentId: string,
): Promise<void> {
  const entries = await readdir(resultsDir, { withFileTypes: true });
  const older = entries
    .filter((entry) => entry.isDirectory() && runFolderName.test(entry.name))
    .map(({ name }) => name)
    .filter((name) => name !== currentId)
    .sort()
    .reverse()
    .slice(keepRuns - 1);
  await Promise.allSettled(
    older.map((name) =>
      rm(join(resultsDir, name), { recursive: true, force: true }),
    ),
  );
}
