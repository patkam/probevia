import type { Driver, EnvironmentVariables } from "@probevia/core";

export const exitCodes = {
  passed: 0,
  failed: 1,
  invalid: 2,
  notRun: 3,
} as const;

export interface InitAnswers {
  name: string;
  url: string;
  environments: Record<string, string>;
  browser: "chromium" | "firefox" | "webkit";
}

export interface CliContext {
  cwd: string;
  processEnv: EnvironmentVariables;
  interactive: boolean;
  out(text: string): void;
  err(text: string): void;
  ask(defaults: { name: string }): Promise<InitAnswers | undefined>;
  driver?: Driver;
}
