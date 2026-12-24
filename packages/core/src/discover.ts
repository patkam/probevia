import { stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import glob from "fast-glob";
import { ProbeviaError } from "./diagnostics.js";

const yamlSuffix = ".probe.yaml";
const typeScriptSuffix = ".probe.ts";
const testSuffixes = [yamlSuffix, typeScriptSuffix];

export function isTypeScriptTest(file: string): boolean {
  return file.endsWith(typeScriptSuffix);
}

export function isYamlTest(file: string): boolean {
  return file.endsWith(yamlSuffix);
}

export function isTestFile(file: string): boolean {
  return testSuffixes.some((suffix) => file.endsWith(suffix));
}

export function testFileName(file: string): string {
  const suffix = testSuffixes.find((candidate) => file.endsWith(candidate));
  return basename(file, suffix);
}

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
    if (!isTestFile(requested)) {
      throw new ProbeviaError({
        message: `${basename(requested)} ไม่ใช่ test file ต้องลงท้ายด้วย ${testSuffixes.join(" หรือ ")}`,
      });
    }
    return [requested];
  }
  const options = { absolute: true, ignore: ["**/node_modules/**"] };
  const found =
    kind === "folder"
      ? await glob("**/*.probe.{yaml,ts}", { ...options, cwd: requested })
      : path === undefined
        ? []
        : await glob(path.replaceAll("\\", "/"), { ...options, cwd });
  return found
    .filter(isTestFile)
    .map((file) => resolve(file))
    .sort();
}
