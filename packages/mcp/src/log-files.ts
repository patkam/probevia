import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const logFolder = "mcp-log";

export async function latestLog(
  resultsDir: string,
): Promise<string | undefined> {
  const folder = join(resultsDir, logFolder);
  const names = await readdir(folder).catch(() => []);
  const latest = names
    .filter((name) => name.endsWith(".jsonl"))
    .sort()
    .at(-1);
  return latest === undefined ? undefined : join(folder, latest);
}
