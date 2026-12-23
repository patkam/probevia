import { checkUrl, ProbeviaError } from "@probevia/core";

export function parseEnvironments(
  entries: readonly string[],
): Record<string, string> {
  const environments: Record<string, string> = {};
  for (const entry of entries) {
    const [, name, url] = /^([\w-]+)=(.+)$/.exec(entry) ?? [];
    if (!name || !url) {
      throw new ProbeviaError({
        message: `environment "${entry}" ต้องเขียนแบบ dev=https://dev.example.com`,
      });
    }
    const problem = checkUrl(url);
    if (problem) throw new ProbeviaError({ message: problem });
    environments[name] = url;
  }
  return environments;
}
