import { StepError } from "@probevia/core";
import {
  type Locator,
  type SimpleLocator,
  type StepOf,
  type StepProblem,
  withNamedFallback,
} from "@probevia/schema";
import type { Page, Locator as PageLocator } from "playwright-core";
import { severalFound, toStepError } from "./errors.js";
import {
  type Candidate,
  describeTarget,
  firstPresent,
  notFound,
  reportFallback,
  type Target,
  targetOf,
} from "./locate.js";
import type { StepClock } from "./poll.js";

type ExpectAction = StepOf<"expect">["expect"];
type UrlMatcher = Extract<ExpectAction, { url: unknown }>["url"];
type TextMatcher = string | { equals: string } | { contains: string };
type CountMatcher = number | { min?: number; max?: number };

interface Checks {
  text?: TextMatcher;
  value?: TextMatcher;
  count?: CountMatcher;
  visible?: true;
  hidden?: true;
}

type ElementAction = Checks & { fallback?: SimpleLocator[] };

const locatorKeys = ["role", "label", "placeholder", "testId", "css"];

export const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

export function compareText(
  actual: string,
  matcher: TextMatcher,
  normalize: (text: string) => string,
  kind: StepProblem["kind"],
): StepError | undefined {
  const found = normalize(actual);
  if (typeof matcher === "object" && "contains" in matcher) {
    return found.includes(normalize(matcher.contains))
      ? undefined
      : new StepError(`คาดว่ามีคำว่า "${matcher.contains}" แต่เจอ "${found}"`, {
          kind,
          expected: matcher.contains,
          actual: found,
        });
  }
  const wanted = typeof matcher === "string" ? matcher : matcher.equals;
  return found === normalize(wanted)
    ? undefined
    : new StepError(`คาดว่าเป็น "${wanted}" แต่เจอ "${found}"`, {
        kind,
        expected: wanted,
        actual: found,
      });
}

function compareCount(
  actual: number,
  matcher: CountMatcher,
): StepError | undefined {
  const { min, max } =
    typeof matcher === "number" ? { min: matcher, max: matcher } : matcher;
  if (actual >= (min ?? 0) && actual <= (max ?? Number.POSITIVE_INFINITY)) {
    return undefined;
  }
  const limits = [
    min === max ? `${min}` : undefined,
    min !== max && min !== undefined ? `อย่างน้อย ${min}` : undefined,
    min !== max && max !== undefined ? `ไม่เกิน ${max}` : undefined,
  ];
  const expected = limits.filter(Boolean).join(" และ ");
  return new StepError(`คาดว่ามี ${expected} รายการ แต่เจอ ${actual}`, {
    kind: "count",
    expected: min === max ? `${min}` : `${min ?? 0}–${max ?? "∞"}`,
    actual: String(actual),
  });
}

function onlyOne(values: string[]): string {
  const [value] = values;
  if (value === undefined) {
    throw new StepError("element หายไประหว่างตรวจ", { kind: "notFound" });
  }
  if (values.length > 1) throw severalFound(values.length);
  return value;
}

const visibleCount = (element: PageLocator) =>
  element.filter({ visible: true }).count();

async function checkHidden(target: Target): Promise<StepError | undefined> {
  for (const { description, element } of [target.primary, ...target.fallback]) {
    if ((await visibleCount(element)) > 0) {
      return new StepError(`คาดว่าไม่เห็น ${description} แต่ยังเห็นอยู่`, {
        kind: "stillVisible",
      });
    }
  }
  return undefined;
}

async function checkPresent(
  { element }: Candidate,
  { text, value, visible }: Checks,
): Promise<StepError | undefined> {
  if (visible && (await visibleCount(element)) === 0) {
    return new StepError("มี element นี้แต่ถูกซ่อนอยู่", { kind: "blocked" });
  }
  if (text !== undefined) {
    const read = onlyOne(await element.allInnerTexts());
    const problem = compareText(read, text, collapse, "text");
    if (problem) return problem;
  }
  if (value !== undefined) {
    const read = onlyOne(
      await element.evaluateAll((nodes) =>
        nodes.map((node) => String((node as { value?: unknown }).value ?? "")),
      ),
    );
    return compareText(read, value, (raw) => raw, "value");
  }
  return undefined;
}

export async function expectVisibility(
  target: Target,
  state: "visible" | "hidden",
  clock: StepClock,
): Promise<void> {
  await expectElement(target, { [state]: true }, clock);
}

async function expectElement(
  target: Target,
  checks: Checks,
  clock: StepClock,
): Promise<void> {
  const { count, hidden } = checks;
  await clock.poll(async () => {
    if (hidden) return checkHidden(target);
    const found = await firstPresent(target, clock);
    if (count !== undefined) {
      const actual = found ? await found.element.count() : 0;
      const problem = compareCount(actual, count);
      if (problem) {
        return problem.reworded(
          (message) => `${describeTarget(target)}: ${message}`,
        );
      }
    }
    const { text, value, visible } = checks;
    const needsElement = visible || text !== undefined || value !== undefined;
    if (!found) {
      return needsElement ? notFound(target) : undefined;
    }
    const problem = await checkPresent(found, checks).catch(toStepError);
    if (problem) {
      return problem.reworded((message) => `${found.description}: ${message}`);
    }
    reportFallback(target, found, clock);
    return undefined;
  });
}

function decode(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

function compareUrl(
  current: string,
  matcher: UrlMatcher,
  baseUrl: string | undefined,
): StepError | undefined {
  const shown = decode(current);
  const wrong = (message: string, expected: string) =>
    new StepError(message, { kind: "url", expected, actual: shown });
  if (typeof matcher === "object" && "contains" in matcher) {
    return [current, shown].some((url) => url.includes(matcher.contains))
      ? undefined
      : wrong(
          `คาดว่า URL มี "${matcher.contains}" แต่เจอ "${shown}"`,
          matcher.contains,
        );
  }
  if (typeof matcher === "object" && "matches" in matcher) {
    const pattern = new RegExp(matcher.matches);
    return [current, shown].some((url) => pattern.test(url))
      ? undefined
      : wrong(
          `คาดว่า URL ตรงกับ /${matcher.matches}/ แต่เจอ "${shown}"`,
          `/${matcher.matches}/`,
        );
  }
  const wanted = typeof matcher === "string" ? matcher : matcher.equals;
  const resolved = URL.canParse(wanted, baseUrl)
    ? new URL(wanted, baseUrl).href
    : wanted;
  return current === resolved
    ? undefined
    : wrong(
        `คาดว่า URL เป็น "${decode(resolved)}" แต่เจอ "${shown}"`,
        decode(resolved),
      );
}

export async function runExpect(
  page: Page,
  action: ExpectAction,
  clock: StepClock,
  baseUrl: string | undefined,
): Promise<void> {
  if ("url" in action) {
    await clock.poll(async () => compareUrl(page.url(), action.url, baseUrl));
    return;
  }
  const { count, visible, hidden, ...rest } = action as ElementAction;
  const hasLocator = locatorKeys.some((key) => key in rest);
  const { text, value, ...located } = rest;
  const locator = (hasLocator ? located : { ...located, text }) as Locator;
  const readsElement =
    value !== undefined || (hasLocator && text !== undefined);
  const target = targetOf(
    page,
    readsElement ? locator : withNamedFallback(locator),
  );
  const checks: Checks = {
    count,
    visible,
    hidden,
    value,
    ...(hasLocator ? { text } : {}),
  };
  const unspecified = Object.values(checks).every(
    (check) => check === undefined,
  );
  await expectElement(target, unspecified ? { visible: true } : checks, clock);
}
