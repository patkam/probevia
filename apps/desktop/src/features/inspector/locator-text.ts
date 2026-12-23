import type { Locator, SimpleLocator } from "@probevia/schema";

export const locatorWays = [
  "role",
  "label",
  "text",
  "placeholder",
  "testId",
  "css",
] as const;

export type LocatorWay = (typeof locatorWays)[number];

export function wayOf(locator: Locator | SimpleLocator): LocatorWay {
  return locatorWays.find((way) => way in locator) ?? "css";
}

export function searchedValue(locator: Locator | SimpleLocator): string {
  return (locator as Partial<Record<LocatorWay, string>>)[wayOf(locator)] ?? "";
}

export function locatorText(locator: Locator | SimpleLocator): string {
  const way = wayOf(locator);
  const value = searchedValue(locator);
  if (way === "css") return `css=${value}`;
  if (!("role" in locator)) return `${way}="${value}"`;
  const { name } = locator;
  return name === undefined ? `role=${value}` : `role=${value} name="${name}"`;
}

export function locatorsIn({
  fallback = [],
  ...main
}: Locator): [SimpleLocator, ...SimpleLocator[]] {
  return [main as SimpleLocator, ...fallback];
}

const same = (left: SimpleLocator, right: SimpleLocator) =>
  JSON.stringify(left) === JSON.stringify(right);

export function joinLocators([
  main,
  ...spares
]: readonly SimpleLocator[]): Locator {
  const fallback = spares.filter(
    (spare, index) =>
      !same(spare, main as SimpleLocator) &&
      spares.findIndex((other) => same(other, spare)) === index,
  );
  return {
    ...(main as SimpleLocator),
    ...(fallback.length > 0 ? { fallback } : {}),
  } as Locator;
}

const mostSpares = 3;

export function withMain(locator: Locator, main: SimpleLocator): Locator {
  const { fallback = [], ...joined } = joinLocators([
    main,
    ...locatorsIn(locator),
  ]);
  const kept = fallback.slice(0, mostSpares);
  return {
    ...joined,
    ...(kept.length > 0 ? { fallback: kept } : {}),
  } as Locator;
}

export function textCheckLocator(locator: Locator): Locator | undefined {
  const locators = locatorsIn(locator);
  const main = locators.find((item) => !("text" in item));
  return main && withMain(locator, main);
}
