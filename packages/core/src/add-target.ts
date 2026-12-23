import { readFile } from "node:fs/promises";
import { isSeq, parseDocument } from "yaml";
import { defaultAllowlist } from "./allowlist.js";
import { loadProject, parseConfig } from "./config.js";
import { checkUrl } from "./create-project.js";
import { ProbeviaError } from "./diagnostics.js";
import { replaceFile } from "./replace-file.js";
import type { EnvironmentVariables } from "./variables.js";

export interface AddTargetOptions {
  file: string;
  name: string;
  baseUrl: string;
  processEnv?: EnvironmentVariables;
}

export interface AddTargetResult {
  allowed: boolean;
  host: string;
}

async function currentAllowlist(
  file: string,
  envNames: readonly string[],
  processEnv: EnvironmentVariables | undefined,
): Promise<string[]> {
  const names = envNames.length > 0 ? envNames : [undefined];
  const lists = await Promise.all(
    names.map(async (envName) => {
      const { config } = await loadProject({
        cwd: ".",
        configPath: file,
        ...(envName === undefined ? {} : { envName }),
        ...(processEnv ? { processEnv } : {}),
      });
      return config.allowlist;
    }),
  );
  return [...new Set(lists.flat())];
}

export async function addTarget({
  file,
  name,
  baseUrl,
  processEnv,
}: AddTargetOptions): Promise<AddTargetResult> {
  const problem = checkUrl(baseUrl);
  if (problem !== undefined) throw new ProbeviaError({ message: problem });
  const text = await readFile(file, "utf8");
  const { source, config } = parseConfig(file, text);
  if (Object.hasOwn(config.targets ?? {}, name)) {
    throw new ProbeviaError(
      source.atKey(["targets", name], `มีเว็บเป้าหมาย "${name}" อยู่แล้ว`),
    );
  }
  const [host = ""] = defaultAllowlist({ [name]: { baseUrl } });
  const document = parseDocument(text);
  document.setIn(["targets", name], document.createNode({ baseUrl }));
  const allowed = config.mcp?.allowAddTargets ?? false;
  const listed = config.mcp?.allowlist;
  if (listed && allowed && !listed.includes(host)) {
    const list = document.getIn(["mcp", "allowlist"]);
    if (isSeq(list)) list.add(document.createNode(host));
  }
  if (!listed && !allowed) {
    const envNames = Object.keys(config.environments ?? {});
    const current = await currentAllowlist(file, envNames, processEnv);
    document.setIn(["mcp", "allowlist"], document.createNode(current));
  }
  const updated = document.toString({ lineWidth: 0 });
  parseConfig(file, updated);
  await replaceFile(file, updated);
  return { allowed: allowed || (listed?.includes(host) ?? false), host };
}
