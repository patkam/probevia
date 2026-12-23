import type { Driver, EnvironmentVariables } from "@probevia/core";
import type { Browser, DownloadableBrowser } from "@probevia/schema";

export const exitCodes = {
  passed: 0,
  failed: 1,
  invalid: 2,
  notRun: 3,
  poolShortage: 4,
} as const;

export interface InitAnswers {
  name: string;
  url: string;
  environments: Record<string, string>;
  browser?: Browser;
}

export interface McpFlags {
  project: string;
  projectsDir?: string;
  envName?: string;
}

export interface CliContext {
  cwd: string;
  processEnv: EnvironmentVariables;
  interactive: boolean;
  color?: boolean;
  write(text: string): void;
  out(text: string): void;
  err(text: string): void;
  ask(defaults: { name: string }): Promise<InitAnswers | undefined>;
  driver?: Driver;
  serveMcp?(flags: McpFlags): Promise<void>;
  isBrowserInstalled?(browser: Browser): boolean;
  installBrowsers?(
    browsers: readonly DownloadableBrowser[],
    extraArgs?: readonly string[],
  ): Promise<number>;
}
