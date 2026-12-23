import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach } from "vitest";
import { ProbeviaError } from "../src/index.js";

const folders: string[] = [];

afterEach(async () => {
  await Promise.all(
    folders.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

export async function project(
  files: Record<string, string> = {},
  existing?: string,
): Promise<string> {
  const dir = existing ?? (await mkdtemp(join(tmpdir(), "probevia-")));
  if (!existing) folders.push(dir);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
  }
  return dir;
}

export async function failure(
  action: () => unknown,
): Promise<ProbeviaError["diagnostics"]> {
  try {
    await action();
  } catch (error) {
    if (error instanceof ProbeviaError) return error.diagnostics;
    throw error;
  }
  throw new Error("expected a ProbeviaError");
}
