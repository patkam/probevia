import { hideIfSecret, StepError, type StorageSnapshot } from "@probevia/core";
import type { StepOf } from "@probevia/schema";
import type { Cookie, Page } from "playwright-core";
import { explain } from "./errors.js";
import type { StepClock } from "./poll.js";

type StorageAction = StepOf<"storage">["storage"];
type StorageMatcher = Extract<StorageAction, { expect: unknown }>["expect"];
type CookieToSet = Extract<StorageAction, { type: "cookie"; set: true }>;
type WebStorageType = Exclude<StorageAction["type"], "cookie">;

interface WebStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
}

interface WebStorageCall {
  type: WebStorageType;
  method: keyof WebStorage;
  args: string[];
}

export const notOpened = "about:blank";
const longestShownValue = 500;

function siteUrl(page: Page, baseUrl: string | undefined): string {
  const current = page.url();
  if (current !== notOpened) return current;
  if (baseUrl !== undefined) return baseUrl;
  throw new Error("ไม่รู้ว่าเป็นเว็บไหน ใส่ target ใน test หรือย้าย step นี้ไปหลัง goto");
}

type TimeLeft = Pick<StepClock, "remainingMs">;

export async function visitEmptyPage<Value>(
  page: Page,
  url: string,
  clock: TimeLeft,
  action: () => Promise<Value>,
): Promise<Value> {
  const { href } = new URL("/", url);
  const isEmptyPage = (requested: URL) => requested.href === href;
  await page.route(isEmptyPage, (route) =>
    route.fulfill({ contentType: "text/html", body: "" }),
  );
  try {
    await page.goto(href, { timeout: clock.remainingMs });
    return await action();
  } finally {
    await page.goto(notOpened);
    await page.unroute(isEmptyPage);
  }
}

async function callWebStorage(
  page: Page,
  baseUrl: string | undefined,
  clock: StepClock,
  call: WebStorageCall,
): Promise<string | null> {
  const evaluate = () =>
    page.evaluate(({ type, method, args }) => {
      const storage = (globalThis as unknown as Record<string, WebStorage>)[
        type
      ] as WebStorage;
      const run = storage[method] as (...values: string[]) => string | null;
      return run.apply(storage, args) ?? null;
    }, call);
  const url = siteUrl(page, baseUrl);
  return page.url() === notOpened
    ? visitEmptyPage(page, url, clock, evaluate)
    : evaluate();
}

function belongsTo(host: string, { domain }: Cookie): boolean {
  return domain.startsWith(".") ? `.${host}`.endsWith(domain) : host === domain;
}

async function cookiesNamed(
  page: Page,
  url: string,
  name: string,
): Promise<Cookie[]> {
  const context = page.context();
  const { hostname } = new URL(url);
  const sent = await context.cookies(url);
  const others = (await context.cookies()).filter((cookie) =>
    belongsTo(hostname, cookie),
  );
  return [...sent, ...others].filter((cookie) => cookie.name === name);
}

async function setCookie(
  page: Page,
  url: string,
  { key, value, domain, path = "/", httpOnly, secure }: CookieToSet,
): Promise<void> {
  const context = page.context();
  try {
    await context.addCookies([
      {
        name: key,
        value,
        domain: domain ?? new URL(url).hostname,
        path,
        ...(httpOnly === undefined ? {} : { httpOnly }),
        ...(secure === undefined ? {} : { secure }),
      },
    ]);
  } catch (error) {
    throw new Error(`ตั้ง cookie "${key}" ไม่ได้: ${explain(error)}`);
  }
  const stored = (await context.cookies()).some(
    (cookie) => cookie.name === key && cookie.path === path,
  );
  if (!stored) throw new Error(`ตั้ง cookie "${key}" ไม่ได้: browser ไม่รับค่านี้`);
}

function compare(
  key: string,
  actual: string | null,
  matcher: StorageMatcher,
): StepError | undefined {
  const hidden = (value: string) => {
    const shown = hideIfSecret(key, value);
    return shown.length > longestShownValue
      ? `${shown.slice(0, longestShownValue)}…`
      : shown;
  };
  const show = (value: string) => `"${hidden(value)}"`;
  const wrong = (message: string, expected?: string) =>
    new StepError(message, {
      kind: "storage",
      ...(expected === undefined ? {} : { expected: hidden(expected) }),
      ...(actual === null ? {} : { actual: hidden(actual) }),
    });
  if ("exists" in matcher) {
    if (matcher.exists === (actual !== null)) return undefined;
    return wrong(
      actual === null ? "คาดว่ามีค่า แต่ไม่พบ" : `คาดว่าไม่มีค่า แต่เจอ ${show(actual)}`,
    );
  }
  const found = actual === null ? "ไม่พบค่า" : `เจอ ${show(actual)}`;
  if ("contains" in matcher) {
    return actual?.includes(matcher.contains)
      ? undefined
      : wrong(
          `คาดว่ามีคำว่า ${show(matcher.contains)} แต่${found}`,
          matcher.contains,
        );
  }
  return actual === matcher.equals
    ? undefined
    : wrong(`คาดว่าเป็น ${show(matcher.equals)} แต่${found}`, matcher.equals);
}

async function expectStored(
  { type, key }: { type: string; key: string },
  matcher: StorageMatcher,
  clock: StepClock,
  read: () => Promise<string | null>,
): Promise<void> {
  await clock.poll(async () => {
    const problem = compare(key, await read(), matcher);
    return problem?.reworded((message) => `${type} "${key}": ${message}`);
  });
}

async function runCookie(
  page: Page,
  action: StorageAction,
  clock: StepClock,
  baseUrl: string | undefined,
): Promise<void> {
  const context = page.context();
  if ("clear" in action) return context.clearCookies();
  if ("set" in action) {
    return setCookie(page, siteUrl(page, baseUrl), action as CookieToSet);
  }
  if ("remove" in action) {
    const url = siteUrl(page, baseUrl);
    for (const { name, domain, path } of await cookiesNamed(
      page,
      url,
      action.key,
    )) {
      await context.clearCookies({ name, domain, path });
    }
    return;
  }
  await expectStored(action, action.expect, clock, async () => {
    const url = siteUrl(page, baseUrl);
    const [cookie] = await cookiesNamed(page, url, action.key);
    return cookie?.value ?? null;
  });
}

export async function runStorage(
  page: Page,
  action: StorageAction,
  clock: StepClock,
  baseUrl: string | undefined,
): Promise<void> {
  siteUrl(page, baseUrl);
  if (action.type === "cookie") return runCookie(page, action, clock, baseUrl);
  const { type } = action;
  const call = (method: keyof WebStorage, ...args: string[]) =>
    callWebStorage(page, baseUrl, clock, { type, method, args });
  if ("expect" in action) {
    return expectStored(action, action.expect, clock, () =>
      call("getItem", action.key),
    );
  }
  await clock.poll(async () => {
    if ("set" in action) await call("setItem", action.key, action.value);
    else if ("remove" in action) await call("removeItem", action.key);
    else await call("clear");
    return undefined;
  });
}

async function savedOnDisk(page: Page, origin: string) {
  const { origins } = await page.context().storageState();
  const saved = origins.find((site) => site.origin === origin);
  return Object.fromEntries(
    (saved?.localStorage ?? []).map(({ name, value }) => [name, value]),
  );
}

export async function readStorage(
  page: Page,
  baseUrl: string | undefined,
): Promise<StorageSnapshot | undefined> {
  const opened = page.url() !== notOpened;
  const url = opened ? page.url() : baseUrl;
  if (url === undefined || !/^https?:/.test(url)) return undefined;
  const { origin, hostname } = new URL(url);
  const [webStorage, cookies] = await Promise.all([
    opened
      ? page.evaluate<Pick<StorageSnapshot, "localStorage" | "sessionStorage">>(
          "({ localStorage: { ...localStorage }, sessionStorage: { ...sessionStorage } })",
        )
      : savedOnDisk(page, origin).then((localStorage) => ({ localStorage })),
    page.context().cookies(),
  ]);
  return {
    origin,
    ...webStorage,
    cookies: cookies
      .filter((cookie) => belongsTo(hostname, cookie))
      .map(({ name, value, domain, path, httpOnly }) => ({
        name,
        value,
        domain,
        path,
        httpOnly,
      })),
  };
}
