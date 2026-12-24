import { join } from "node:path";
import {
  configFileName,
  defaultAllowlist,
  type EnvironmentVariables,
  loadProject,
  type ProjectContext,
} from "@probevia/core";
import { latestLog, setupText } from "@probevia/mcp/setup";
import type { McpSettings } from "@probevia/protocol";
import type { ProjectConfig } from "@probevia/schema";

const load = (
  path: string,
  processEnv: EnvironmentVariables,
): Promise<ProjectContext | undefined> =>
  loadProject({
    cwd: path,
    configPath: join(path, configFileName),
    processEnv,
  }).catch(() => undefined);

export async function readMcp(
  path: string,
  { mcp, targets = {} }: ProjectConfig,
  processEnv: EnvironmentVariables,
  cli: readonly string[],
): Promise<McpSettings> {
  const allowlist =
    mcp?.allowlist ??
    (await load(path, processEnv))?.config.allowlist ??
    defaultAllowlist(targets);
  return {
    enabled: mcp?.enabled ?? true,
    allowlist,
    setupText: setupText({
      client: "claude-desktop",
      platform: process.platform === "win32" ? "windows" : "macos",
      project: path,
      command: cli,
    }),
  };
}

export async function latestMcpLog(
  path: string,
  processEnv: EnvironmentVariables,
): Promise<string | null> {
  const project = await load(path, processEnv);
  const file = project && (await latestLog(project.config.settings.resultsDir));
  return file ?? null;
}
