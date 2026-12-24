import { rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  looksSecret,
  type ProjectConfig,
  secretBehind,
} from "@probevia/schema";
import { configFileName } from "./config.js";
import { ProbeviaError } from "./diagnostics.js";
import { readConfig, updateConfig } from "./edit-config.js";
import { readEnvFiles } from "./env-files.js";
import { ignorePrivateFiles, readIfPresent } from "./private-files.js";
import { saveSecret, secretFileOf } from "./save-secret.js";
import { readSecretStatus } from "./secret-status.js";
import type { EnvironmentVariables } from "./variables.js";

const asciiName = /^[A-Za-z_]\w*$/;

export interface SecretVariable {
  environment: string;
  name: string;
  value?: string | undefined;
}

function environmentIn(config: ProjectConfig, name: string) {
  const environments = config.environments ?? {};
  const found = Object.hasOwn(environments, name)
    ? environments[name]
    : undefined;
  if (!found) {
    throw new ProbeviaError({ message: `ไม่มี environment "${name}"` });
  }
  return found;
}

const valueIn = (
  variables: Readonly<Record<string, unknown>> | undefined,
  name: string,
) =>
  variables && Object.hasOwn(variables, name) ? variables[name] : undefined;

async function chooseSecretName(
  root: string,
  config: ProjectConfig,
  { environment, name }: SecretVariable,
  processEnv: EnvironmentVariables,
): Promise<string> {
  const elsewhere = Object.values(config.environments ?? {})
    .map(({ variables }) => secretBehind(valueIn(variables, name)))
    .find((secret) => secret !== undefined);
  if (elsewhere !== undefined) return elsewhere;
  const plain = asciiName.test(name) ? name.toUpperCase() : "";
  const wanted = looksSecret(plain)
    ? plain
    : ["SECRET", plain].filter(Boolean).join("_");
  const { shared, own } = await readEnvFiles(root, environment);
  const used = await readSecretStatus(root, config, processEnv);
  const taken = new Set([
    ...Object.keys({ ...processEnv, ...shared, ...own }),
    ...used.map((secret) => secret.name),
  ]);
  let chosen = wanted;
  for (let number = 2; taken.has(chosen); number += 1) {
    chosen = `${wanted}_${number}`;
  }
  return chosen;
}

export async function saveSecretVariable(
  root: string,
  variable: SecretVariable,
  processEnv: EnvironmentVariables,
): Promise<void> {
  const { environment, name } = variable;
  const file = join(root, configFileName);
  const config = await readConfig(file);
  const current = valueIn(environmentIn(config, environment).variables, name);
  const known = secretBehind(current);
  const plain = known === undefined ? String(current ?? "") : "";
  if (variable.value === undefined && plain.includes("${")) {
    throw new ProbeviaError({
      message: `ค่าของ "${name}" เรียกค่าอื่นอยู่ จึงเปลี่ยนเป็นค่าลับไม่ได้ พิมพ์ค่าจริงแทนก่อน`,
    });
  }
  const value = variable.value ?? plain;
  const secret =
    known ?? (await chooseSecretName(root, config, variable, processEnv));
  if (value !== "") {
    await saveSecret(root, { name: secret, value, environment }, processEnv);
  }
  if (known === undefined) {
    await updateConfig(file, [
      {
        path: ["environments", environment, "variables", name],
        value: `\${env.${secret}}`,
      },
    ]);
  }
}

async function copySecrets(
  root: string,
  from: string,
  to: string,
): Promise<string | undefined> {
  const text = await readIfPresent(join(root, `.env.${from}`));
  if (text === undefined) return undefined;
  const file = secretFileOf(root, to);
  await ignorePrivateFiles(root);
  try {
    await writeFile(file, text, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new ProbeviaError({
      message: `มีไฟล์ ${basename(file)} อยู่แล้ว ย้ายหรือลบไฟล์นั้นก่อน`,
    });
  }
  return file;
}

export async function copyEnvironment(
  root: string,
  from: string,
  to: string,
): Promise<void> {
  const file = join(root, configFileName);
  const config = await readConfig(file);
  const value = environmentIn(config, from);
  if (Object.hasOwn(config.environments ?? {}, to)) {
    throw new ProbeviaError({ message: `มี environment "${to}" อยู่แล้ว` });
  }
  const secrets = await copySecrets(root, from, to);
  try {
    await updateConfig(file, [
      { path: ["environments", to], value },
      ...(config.defaultEnv === undefined
        ? [{ path: ["defaultEnv"] as const, value: from }]
        : []),
    ]);
  } catch (error) {
    if (secrets !== undefined) await rm(secrets);
    throw error;
  }
}
