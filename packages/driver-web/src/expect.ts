import type { SimpleLocator, StepOf } from "@probevia/schema";
import type { Page, Locator as PageLocator } from "playwright-core";
import { manyMatches } from "./errors.js";
import {
  type Candidate,
  describeTarget,
  firstPresent,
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

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

function compareText(
  actual: string,
  matcher: TextMatcher,
  normalize: (text: string) => string,
): string | undefined {
  const found = normalize(actual);
  if (typeof matcher === "object" && "contains" in matcher) {
    return found.includes(normalize(matcher.contains))
      ? undefined
      : `คาดว่ามีคำว่า "${matcher.contains}" แต่เจอ "${found}"`;
  }
  const wanted = typeof matcher === "string" ? matcher : matcher.equals;
  return found === normalize(wanted)
    ? undefined
    : `คาดว่าเป็น "${wanted}" แต่เจอ "${found}"`;
}

function compareCount(
  actual: number,
  matcher: CountMatcher,
): string | undefined {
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
  return `คาดว่ามี ${limits.filter(Boolean).join(" และ ")} รายการ แต่เจอ ${actual}`;
}

function onlyOne(values: string[]): string | { value: string } {
  const [value] = values;
  if (value === undefined) return "element หายไประหว่างตรวจ";
  return values.length > 1 ? manyMatches(values.length) : { value };
}

const visibleCount = (element: PageLocator) =>
  element.filter({ visible: true }).count();

async function checkHidden(target: Target): Promise<string | undefined> {
  for (const { description, element } of [target.primary, ...target.fallback]) {
    if ((await visibleCount(element)) > 0) {
      return `คาดว่าไม่เห็น ${description} แต่ยังเห็นอยู่`;
    }
  }
  return undefined;
}

async function checkPresent(
  { element }: Candidate,
  { text, value, visible }: Checks,
): Promise<string | undefined> {
  if (visible && (await visibleCount(element)) === 0) {
    return "มี element นี้แต่ถูกซ่อนอยู่";
  }
  if (text !== undefined) {
    const read = onlyOne(await element.allInnerTexts());
    if (typeof read === "string") return read;
    const problem = compareText(read.value, text, collapse);
    if (problem) return problem;
  }
  if (value !== undefined) {
    const read = onlyOne(
      await element.evaluateAll((nodes) =>
        nodes.map((node) => String((node as { value?: unknown }).value ?? "")),
      ),
    );
    if (typeof read === "string") return read;
    return compareText(read.value, value, (raw) => raw);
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
      if (problem) return `${describeTarget(target)}: ${problem}`;
    }
    const { text, value, visible } = checks;
    const needsElement = visible || text !== undefined || value !== undefined;
    if (!found) {
      return needsElement
        ? `ไม่พบ element ${describeTarget(target)}`
        : undefined;
    }
    const problem = await checkPresent(found, checks);
    if (problem) return `${found.description}: ${problem}`;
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
): string | undefined {
  const shown = decode(current);
  if (typeof matcher === "object" && "contains" in matcher) {
    return [current, shown].some((url) => url.includes(matcher.contains))
      ? undefined
      : `คาดว่า URL มี "${matcher.contains}" แต่เจอ "${shown}"`;
  }
  if (typeof matcher === "object" && "matches" in matcher) {
    const pattern = new RegExp(matcher.matches);
    return [current, shown].some((url) => pattern.test(url))
      ? undefined
      : `คาดว่า URL ตรงกับ /${matcher.matches}/ แต่เจอ "${shown}"`;
  }
  const wanted = typeof matcher === "string" ? matcher : matcher.equals;
  const resolved = URL.canParse(wanted, baseUrl)
    ? new URL(wanted, baseUrl).href
    : wanted;
  return current === resolved
    ? undefined
    : `คาดว่า URL เป็น "${decode(resolved)}" แต่เจอ "${shown}"`;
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
  const target = targetOf(
    page,
    (hasLocator ? located : { ...located, text }) as SimpleLocator,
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
