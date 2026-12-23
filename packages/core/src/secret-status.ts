import { readFile } from "node:fs/promises";
import { join } from "node:path";
import glob from "fast-glob";
import { loadEnvironmentVariables } from "./env-files.js";
import { SecretRegistry } from "./secrets.js";
import type { EnvironmentVariables } from "./variables.js";

const reference = /\$\{env\.([A-Za-z_]\w*)\}/g;
const sources = [
  "probevia.config.yaml",
  "tests/**/*.probe.{yaml,ts}",
  "flows/**/*.flow.yaml",
];

export interface SecretStatus {
  name: string;
  missingIn: string[];
}

export async function readSecretStatus(
  root: string,
  environments: readonly string[],
  processEnv: EnvironmentVariables,
): Promise<SecretStatus[]> {
  const files = await glob(sources, { cwd: root });
  const texts = await Promise.all(
    files.map((file) => readFile(join(root, file), "utf8")),
  );
  const names = new Set(
    texts.flatMap((text) =>
      [...text.matchAll(reference)].map(([, name]) => name as string),
    ),
  );
  const values = await Promise.all(
    environments.map(async (name) => ({
      name,
      env: await loadEnvironmentVariables(
        root,
        name || undefined,
        processEnv,
        new SecretRegistry(),
      ),
    })),
  );
  return [...names].sort().map((name) => ({
    name,
    missingIn: values
      .filter(({ env }) => !env[name])
      .map((environment) => environment.name),
  }));
}
