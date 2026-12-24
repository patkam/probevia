import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ignoredPaths = [".env", ".env.*", "!.env.example", "probevia-results/"];

export async function readIfPresent(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function ignorePrivateFiles(root: string): Promise<boolean> {
  const file = join(root, ".gitignore");
  const current = (await readIfPresent(file)) ?? "";
  const lines = current.split(/\r?\n/).map((line) => line.trim());
  const missing = ignoredPaths.filter((path) => !lines.includes(path));
  if (missing.length === 0) return false;
  const separator = current === "" || current.endsWith("\n") ? "" : "\n";
  await writeFile(file, `${current}${separator}${missing.join("\n")}\n`);
  return true;
}
