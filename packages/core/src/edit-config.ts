import { readFile } from "node:fs/promises";
import type { ProjectConfig } from "@probevia/schema";
import { parseConfig } from "./config.js";
import { ProbeviaError } from "./diagnostics.js";
import { replaceFile } from "./replace-file.js";
import { looksSecret } from "./secrets.js";
import { deleteYamlValue, setYamlValue } from "./yaml-edit.js";

export interface ConfigChange {
  path: readonly [keyof ProjectConfig, ...string[]];
  value?: unknown;
}

function plainSecrets(value: unknown, path: readonly string[]): string[] {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) =>
      plainSecrets(item, [...path, key]),
    );
  }
  const name = path.at(-1) ?? "";
  const isPlain = String(value).replace(/\$\{env\.\w+\}/g, "") !== "";
  return path.includes("variables") && looksSecret(name) && isPlain
    ? [name]
    : [];
}

function isEnvironment(path: readonly string[]): boolean {
  return path[0] === "environments" && path.length === 2;
}

export async function readConfig(file: string): Promise<ProjectConfig> {
  return parseConfig(file, await readFile(file, "utf8")).config;
}

export async function updateConfig(
  file: string,
  changes: readonly ConfigChange[],
): Promise<ProjectConfig> {
  const secrets = changes.flatMap(({ path, value }) =>
    plainSecrets(value, path),
  );
  if (secrets.length > 0) {
    throw new ProbeviaError(
      secrets.map((name) => ({
        file,
        message: `"${name}" ดูเป็นค่าลับ ให้ย้ายไป .env แล้วเรียกด้วย "\${env.NAME}"`,
      })),
    );
  }
  const text = await readFile(file, "utf8");
  parseConfig(file, text);
  const updated = changes.reduce(
    (edited, { path, value }) =>
      value === undefined
        ? deleteYamlValue(edited, path, isEnvironment)
        : setYamlValue(edited, path, value),
    text,
  );
  const { config } = parseConfig(file, updated);
  if (updated !== text) await replaceFile(file, updated);
  return config;
}
