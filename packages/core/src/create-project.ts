import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser } from "@probevia/schema";
import glob from "fast-glob";
import { type Document, parseDocument, visit } from "yaml";
import { configFileName, parseConfig } from "./config.js";
import { ProbeviaError } from "./diagnostics.js";

export const projectTemplates = ["web"] as const;

export type ProjectTemplate = (typeof projectTemplates)[number];

export interface CreateProjectOptions {
  dir: string;
  name: string;
  url: string;
  targetName?: string;
  environments?: Record<string, string>;
  browser?: Browser;
  template?: ProjectTemplate;
  force?: boolean;
}

export interface CreateProjectResult {
  created: string[];
  kept: string[];
}

const templatesFolder = fileURLToPath(new URL("../templates", import.meta.url));
const ignoredPaths = [".env", ".env.*", "!.env.example", "probevia-results/"];

const valuesOf = (options: CreateProjectOptions): Record<string, string> => ({
  projectName: options.name,
  baseUrl: options.url,
  targetName: options.targetName ?? "web",
});

export function checkUrl(url: string): string | undefined {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  return parsed && ["http:", "https:"].includes(parsed.protocol)
    ? undefined
    : `"${url}" ไม่ใช่ URL ต้องขึ้นต้นด้วย http:// หรือ https://`;
}

function fillText(text: string, values: Record<string, string>): string {
  return text.replace(
    /\{\{(\w+)\}\}/g,
    (placeholder, name: string) => values[name] ?? placeholder,
  );
}

function fillYaml(text: string, values: Record<string, string>): Document {
  const document = parseDocument(text);
  visit(document, {
    Scalar: (_key, node) => {
      if (typeof node.value !== "string") return;
      const filled = fillText(node.value, values);
      if (filled === node.value) return;
      node.value = filled;
      node.type = "PLAIN";
    },
  });
  return document;
}

function buildConfig(text: string, options: CreateProjectOptions): string {
  const document = fillYaml(text, valuesOf(options));
  const environments = Object.entries(options.environments ?? {});
  if (environments.length > 0) {
    const [targetName] = Object.keys(document.toJS().targets);
    document.set("defaultEnv", environments[0]?.[0]);
    document.set(
      "environments",
      document.createNode(
        Object.fromEntries(
          environments.map(([name, baseUrl]) => [
            name,
            { targets: { [targetName as string]: { baseUrl } } },
          ]),
        ),
      ),
    );
  }
  if (options.browser) {
    document.setIn(["settings", "browser"], options.browser);
  }
  const config = document.toString();
  parseConfig(configFileName, config);
  return config;
}

async function readTemplate(
  template: ProjectTemplate,
  options: CreateProjectOptions,
): Promise<[string, string][]> {
  const folder = join(templatesFolder, template);
  const paths = await glob("**/*", { cwd: folder, dot: true });
  return Promise.all(
    paths.sort().map(async (path): Promise<[string, string]> => {
      const text = await readFile(join(folder, path), "utf8");
      if (path === configFileName) return [path, buildConfig(text, options)];
      return [
        path,
        text.includes("{{")
          ? fillYaml(text, valuesOf(options)).toString()
          : text,
      ];
    }),
  );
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
  const files = await readTemplate(options.template ?? "web", options);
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
