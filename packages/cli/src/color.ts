import type { EnvironmentVariables } from "@probevia/core";

export function supportsColor(
  isTerminal: boolean | undefined,
  { NO_COLOR, CI, TERM }: EnvironmentVariables,
): boolean {
  return Boolean(isTerminal) && !NO_COLOR && !CI && TERM !== "dumb";
}
