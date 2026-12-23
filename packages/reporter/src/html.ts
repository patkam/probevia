import type { Language } from "@probevia/messages";
import type { Results } from "@probevia/schema";

const placeholder = '"PROBEVIA_RESULTS"';

export function toHtml(
  template: string,
  results: Results,
  language: Language = "th",
): string {
  const json = JSON.stringify(results).replaceAll("<", "\\u003c");
  return template
    .replace('<html lang="th">', `<html lang="${language}">`)
    .replace(placeholder, () => json);
}
