import type { Results } from "@probevia/schema";

const placeholder = '"PROBEVIA_RESULTS"';

export function toHtml(template: string, results: Results): string {
  const json = JSON.stringify(results).replaceAll("<", "\\u003c");
  return template.replace(placeholder, () => json);
}
