import { stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import glob from "fast-glob";
import { ProbeviaError } from "./diagnostics.js";

const testSuffix = ".probe.yaml";

async function kindOf(path: string): Promise<"file" | "folder" | "none"> {
  try {
    return (await stat(path)).isDirectory() ? "folder" : "file";
  } catch {
    return "none";
  }
}

export async function discoverTests(
  cwd: string,
  root: string,
  path: string | undefined,
): Promise<string[]> {
  const requested =
    path === undefined ? join(root, "tests") : resolve(cwd, path);
  const kind = await kindOf(requested);
  if (kind === "file") {
    if (!requested.endsWith(testSuffix)) {
      throw new ProbeviaError({
        message: `${basename(requested)} ไม่ใช่ test file ต้องลงท้ายด้วย ${testSuffix}`,
      });
    }
    return [requested];
  }
  const options = { absolute: true, ignore: ["**/node_modules/**"] };
  const found =
    kind === "folder"
      ? await glob(`**/*${testSuffix}`, { ...options, cwd: requested })
      : path === undefined
        ? []
        : await glob(path.replaceAll("\\", "/"), { ...options, cwd });
  return found
    .filter((file) => file.endsWith(testSuffix))
    .map((file) => resolve(file))
    .sort();
}
