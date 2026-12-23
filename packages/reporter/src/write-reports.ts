import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  displayPath,
  mediaFilesOf,
  type PreparedRun,
  type RunResult,
  recordRuns,
} from "@probevia/core";
import type { Language } from "@probevia/messages";
import { mediaScriptGlobal, type Results } from "@probevia/schema";
import { toHtml } from "./html.js";
import { toJunitXml } from "./junit.js";
import { toResults } from "./results.js";

const templateFile = new URL("../dist/report.html", import.meta.url);

export interface ReportFiles {
  html: string;
  json: string;
  junit: string;
}

export interface ReportOptions {
  cwd: string;
  junitPath?: string;
  language?: Language;
  warn?(message: string): void;
}

async function saveResults(file: string, results: Results): Promise<void> {
  const unfinished = `${file}.tmp`;
  await writeFile(unfinished, `${JSON.stringify(results, null, 2)}\n`);
  await rename(unfinished, file);
}

async function writeMediaScripts(dir: string, { tests }: Results) {
  for (const { path } of tests.flatMap(mediaFilesOf)) {
    const file = join(dir, path);
    const content = await readFile(file).catch(() => undefined);
    if (!content) continue;
    const base64 = content.toString("base64");
    await writeFile(
      `${file}.js`,
      `globalThis.${mediaScriptGlobal}("${base64}");\n`,
    );
  }
}

export async function writeReports(
  prepared: PreparedRun,
  run: RunResult,
  { cwd, junitPath, language, warn }: ReportOptions,
): Promise<ReportFiles> {
  const results = toResults(prepared, run);
  const files: ReportFiles = {
    html: join(run.dir, "report.html"),
    json: join(run.dir, "results.json"),
    junit: join(run.dir, "junit.xml"),
  };
  const { root } = prepared.project.config;
  const junit = toJunitXml(results, displayPath(run.dir, cwd), (file) =>
    displayPath(join(root, file), cwd),
  );
  const template = await readFile(templateFile, "utf8");
  await writeFile(files.junit, junit);
  await writeFile(files.html, toHtml(template, results, language));
  await writeMediaScripts(run.dir, results);
  await saveResults(files.json, results);
  try {
    await recordRuns(dirname(run.dir));
  } catch (error) {
    warn?.((error as Error).message);
  }
  if (junitPath !== undefined) {
    const copy = resolve(cwd, junitPath);
    await mkdir(dirname(copy), { recursive: true });
    await writeFile(copy, junit);
  }
  return files;
}
