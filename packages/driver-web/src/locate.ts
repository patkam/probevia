import { describeLocator, StepError } from "@probevia/core";
import type { SimpleLocator } from "@probevia/schema";
import type {
  FrameLocator,
  Page,
  Locator as PageLocator,
} from "playwright-core";
import type { StepClock } from "./poll.js";

type Role = Parameters<Page["getByRole"]>[0];

export interface Candidate {
  description: string;
  element: PageLocator;
}

export interface Target {
  primary: Candidate;
  fallback: Candidate[];
}

export function framesOf({ frame = [] }: SimpleLocator): string[] {
  return typeof frame === "string" ? [frame] : frame;
}

export function toPageLocator(page: Page, locator: SimpleLocator): PageLocator {
  const place = framesOf(locator).reduce<Page | FrameLocator>(
    (outer, selector) => outer.frameLocator(selector),
    page,
  );
  if ("role" in locator) {
    const { role, name, exact } = locator;
    return place.getByRole(role as Role, { name, exact });
  }
  if ("label" in locator) {
    return place.getByLabel(locator.label, { exact: locator.exact });
  }
  if ("placeholder" in locator) {
    return place.getByPlaceholder(locator.placeholder, {
      exact: locator.exact,
    });
  }
  if ("testId" in locator) return place.getByTestId(locator.testId);
  if ("css" in locator) return place.locator(`css=${locator.css}`);
  return place.getByText(locator.text, { exact: locator.exact });
}

export function targetOf(
  page: Page,
  locator: SimpleLocator & { fallback?: SimpleLocator[] },
): Target {
  const { fallback = [], ...primary } = locator;
  const toCandidate = (item: SimpleLocator): Candidate => ({
    description: describeLocator(item),
    element: toPageLocator(page, item),
  });
  return {
    primary: toCandidate(primary as SimpleLocator),
    fallback: fallback.map(toCandidate),
  };
}

export function describeTarget({ primary, fallback }: Target): string {
  return [primary, ...fallback]
    .map(({ description }) => description)
    .join(" หรือ ");
}

export function notFound(target: Target): StepError {
  return new StepError(`ไม่พบ element ${describeTarget(target)}`, {
    kind: "notFound",
    expected: describeTarget(target),
  });
}

export async function firstPresent(
  target: Target,
  clock: StepClock,
): Promise<Candidate | undefined> {
  const candidates = clock.mayUseFallback
    ? [target.primary, ...target.fallback]
    : [target.primary];
  for (const candidate of candidates) {
    if ((await candidate.element.count()) > 0) return candidate;
  }
  return undefined;
}

export function reportFallback(
  target: Target,
  used: Candidate,
  clock: StepClock,
): void {
  if (used !== target.primary) clock.usedFallback(used.description);
}

export async function find(
  target: Target,
  clock: StepClock,
): Promise<Candidate> {
  let found: Candidate | undefined;
  await clock.poll(async () => {
    found = await firstPresent(target, clock);
    return found ? undefined : notFound(target);
  });
  reportFallback(target, found as Candidate, clock);
  return found as Candidate;
}
