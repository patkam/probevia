import type { TestSummary } from "@probevia/protocol";
import type { Browser } from "@probevia/schema";

export interface TestFilters {
  search: string;
  browser?: Browser;
  tag?: string;
  suite?: string;
}

export function filterTests(
  tests: readonly TestSummary[],
  { search, browser, tag, suite }: TestFilters,
): TestSummary[] {
  const wanted = search.trim().toLowerCase().normalize("NFC");
  const has = (text: string) =>
    text.toLowerCase().normalize("NFC").includes(wanted);
  return tests.filter(
    (test) =>
      (has(test.name) || test.tags.some((item) => has(`#${item}`))) &&
      (browser === undefined || test.browsers.includes(browser)) &&
      (tag === undefined || test.tags.includes(tag)) &&
      (suite === undefined ||
        test.suite === suite ||
        (suite !== "" && test.suite.startsWith(`${suite}/`))),
  );
}

export function sortedUnique(items: readonly string[]): string[] {
  return [...new Set(items)].sort((left, right) => left.localeCompare(right));
}
