import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "dotenv";
import type { SecretRegistry } from "./secrets.js";
import type { EnvironmentVariables } from "./variables.js";

async function readEnvFile(file: string): Promise<Record<string, string>> {
  try {
    return parse(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

export async function readEnvFiles(root: string, envName: string | undefined) {
  return {
    shared: await readEnvFile(join(root, ".env")),
    own: envName ? await readEnvFile(join(root, `.env.${envName}`)) : {},
  };
}

export async function loadEnvironmentVariables(
  root: string,
  envName: string | undefined,
  processEnv: EnvironmentVariables,
  secrets: SecretRegistry,
): Promise<EnvironmentVariables> {
  const { shared, own } = await readEnvFiles(root, envName);
  const fromFiles: Record<string, string> = { ...shared, ...own };
  const merged: Record<string, string | undefined> = {
    ...fromFiles,
    ...processEnv,
  };
  for (const [name, value] of Object.entries(fromFiles)) {
    secrets.add(name, value);
    secrets.add(name, merged[name] ?? value);
  }
  return merged;
}
