import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  type Browser,
  configSchema,
  type ProjectConfig,
  type TestFile,
  testFileSchema,
} from "@probevia/schema";
import { stringify } from "yaml";
import { configFileName } from "./config.js";
import { ProbeviaError } from "./diagnostics.js";

export const projectTemplates = ["web"] as const;

export type ProjectTemplate = (typeof projectTemplates)[number];

export interface CreateProjectOptions {
  dir: string;
  name: string;
  url: string;
  environments?: Record<string, string>;
  browser?: Browser;
  template?: ProjectTemplate;
  force?: boolean;
}

export interface CreateProjectResult {
  created: string[];
  kept: string[];
}

const targetName = "web";
const ignoredPaths = [".env", ".env.*", "!.env.example", "probevia-results/"];

export function checkUrl(url: string): string | undefined {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  return parsed && ["http:", "https:"].includes(parsed.protocol)
    ? undefined
    : `"${url}" ไม่ใช่ URL ต้องขึ้นต้นด้วย http:// หรือ https://`;
}

function buildConfig(options: CreateProjectOptions): ProjectConfig {
  const entries = Object.entries(options.environments ?? {});
  const environments = entries.length > 0 ? entries : [["dev", options.url]];
  return configSchema.parse({
    version: 1,
    name: options.name,
    targets: { [targetName]: { baseUrl: options.url } },
    defaultEnv: environments[0]?.[0],
    environments: Object.fromEntries(
      environments.map(([name, baseUrl]) => [
        name,
        { targets: { [targetName]: { baseUrl } } },
      ]),
    ),
    settings: { browser: options.browser ?? "chromium", timeout: "10s" },
  });
}

function buildExampleTest(): TestFile {
  return testFileSchema.parse({
    name: "เปิดหน้าแรก",
    tags: ["smoke"],
    target: targetName,
    steps: [
      { goto: "/" },
      { expect: { css: "body" } },
      { screenshot: "หน้าแรก" },
    ],
  });
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  );
}

async function updateGitignore(file: string): Promise<boolean> {
  const current = (await exists(file)) ? await readFile(file, "utf8") : "";
  const lines = current.split(/\r?\n/).map((line) => line.trim());
  const missing = ignoredPaths.filter((path) => !lines.includes(path));
  if (missing.length === 0) return false;
  const separator = current === "" || current.endsWith("\n") ? "" : "\n";
  await writeFile(file, `${current}${separator}${missing.join("\n")}\n`);
  return true;
}

export async function createProject(
  options: CreateProjectOptions,
): Promise<CreateProjectResult> {
  const { dir, force = false } = options;
  const problems = [options.url, ...Object.values(options.environments ?? {})]
    .map(checkUrl)
    .filter((message) => message !== undefined);
  if (problems.length > 0) {
    throw new ProbeviaError(problems.map((message) => ({ message })));
  }
  if (!force && (await exists(join(dir, configFileName)))) {
    throw new ProbeviaError({
      file: join(dir, configFileName),
      message: "มี project อยู่แล้ว ใช้ --force ถ้าต้องการเขียนทับ",
    });
  }
  const files: [string, string][] = [
    [configFileName, stringify(buildConfig(options))],
    ["tests/example.probe.yaml", stringify(buildExampleTest())],
    [".env.example", "QA_EMAIL=\nQA_PASSWORD=\n"],
  ];
  const result: CreateProjectResult = { created: [], kept: [] };
  for (const [path, content] of files) {
    const file = join(dir, path);
    if (!force && (await exists(file))) {
      result.kept.push(path);
      continue;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    result.created.push(path);
  }
  const ignoreUpdated = await updateGitignore(join(dir, ".gitignore"));
  result[ignoreUpdated ? "created" : "kept"].push(".gitignore");
  return result;
}
