import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { displayPath, type PreparedRun, type RunResult } from "@probevia/core";
import type { Language } from "@probevia/messages";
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
}

export async function writeReports(
  prepared: PreparedRun,
  run: RunResult,
  { cwd, junitPath, language }: ReportOptions,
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
  await writeFile(files.json, `${JSON.stringify(results, null, 2)}\n`);
  await writeFile(files.junit, junit);
  await writeFile(files.html, toHtml(template, results, language));
  if (junitPath !== undefined) {
    const copy = resolve(cwd, junitPath);
    await mkdir(dirname(copy), { recursive: true });
    await writeFile(copy, junit);
  }
  return files;
}
