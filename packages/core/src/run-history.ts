import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Results, resultsSchema } from "@probevia/schema";
import { ProbeviaError } from "./diagnostics.js";
import { runFolderName } from "./run-folder.js";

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
