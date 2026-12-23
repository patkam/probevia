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

export async function loadEnvironmentVariables(
  root: string,
  envName: string | undefined,
  processEnv: EnvironmentVariables,
  secrets: SecretRegistry,
): Promise<EnvironmentVariables> {
  const shared = await readEnvFile(join(root, ".env"));
  const specific = envName
    ? await readEnvFile(join(root, `.env.${envName}`))
    : {};
  const fromFiles: Record<string, string> = { ...shared, ...specific };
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
