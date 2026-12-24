import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectConfig } from "@probevia/schema";
import glob from "fast-glob";
import { readEnvFiles } from "./env-files.js";
import type { EnvironmentVariables } from "./variables.js";

const reference = /\$\{env\.([A-Za-z_]\w*)\}/g;
const sources = ["tests/**/*.probe.{yaml,ts}", "flows/**/*.flow.yaml"];

export interface SecretStatus {
  name: string;
  usedIn: string[];
  ownIn: string[];
  missingIn: string[];
  isOnComputer: boolean;
}

const namesIn = (text: string) =>
  [...text.matchAll(reference)].map(([, name]) => name as string);

export async function readSecretStatus(
  root: string,
  { environments = {}, ...shared }: ProjectConfig,
  processEnv: EnvironmentVariables,
): Promise<SecretStatus[]> {
  const files = await glob(sources, { cwd: root });
  const texts = await Promise.all(
    files.map((file) => readFile(join(root, file), "utf8")),
  );
  const usedEverywhere = [JSON.stringify(shared), ...texts].flatMap(namesIn);
  const listed = Object.entries(environments);
  const places = await Promise.all(
    (listed.length > 0 ? listed : [["", {}] as const]).map(
      async ([environment, settings]) => ({
        environment,
        used: new Set([
          ...usedEverywhere,
          ...namesIn(JSON.stringify(settings)),
        ]),
        files: await readEnvFiles(root, environment || undefined),
      }),
    ),
  );
  const names = new Set(places.flatMap(({ used }) => [...used]));
  return [...names].sort().map((name) => {
    const using = places.filter(({ used }) => used.has(name));
    const isOnComputer = processEnv[name] !== undefined;
    const namesOf = (chosen: typeof using) =>
      chosen.map(({ environment }) => environment);
    return {
      name,
      usedIn: namesOf(using),
      ownIn: namesOf(using.filter(({ files: { own } }) => own[name])),
      missingIn: namesOf(
        using.filter(
          ({ files: { shared, own } }) =>
            !(processEnv[name] ?? own[name] ?? shared[name]),
        ),
      ),
      isOnComputer,
    };
  });
}
