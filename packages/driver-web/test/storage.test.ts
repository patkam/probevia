import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  type SessionOptions,
} from "@probevia/core";
import type { Step } from "@probevia/schema";
import type { Page } from "playwright-core";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { webDriver } from "../src/index.js";
import type { StepClock } from "../src/poll.js";
import { runStorage } from "../src/storage.js";
import {
  newBrowserStepMs,
  newBrowserTestMs,
  testedBrowser,
} from "./tested-browser.js";

vi.setConfig({ testTimeout: newBrowserTestMs, hookTimeout: newBrowserTestMs });

type StorageStep = Extract<Step, { storage: unknown }>["storage"];

const html = `<!doctype html><meta charset="utf-8"><p id="seen"></p><script>
const seen = [localStorage.getItem("a"), sessionStorage.getItem("a"), document.cookie];
document.querySelector("#seen").textContent = seen.join("|");
setTimeout(() => localStorage.setItem("late", "มาแล้ว"), 150);
</script>`;

let server: Server;
let baseUrl: string;
let requests: { url: string; cookie: string }[] = [];
let session: DriverSession;

const optionsFor = (base?: string): SessionOptions => ({
  testFile: "a.probe.yaml",
  browser: testedBrowser,
  ...(base ? { baseUrl: base } : {}),
  config: {
    root: ".",
    targets: {},
    variables: {},
    mcpEnabled: true,
    allowlist: [],
    pools: {},
    settings: defaultSettings,
  },
});

async function runIn(
  target: DriverSession,
  step: Step,
  timeoutMs = newBrowserStepMs,
) {
  await target.execute(step, {
    timeoutMs,
    signal: AbortSignal.timeout(timeoutMs),
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
  });
}

const run = (step: Step) => runIn(session, step);
const storage = (value: StorageStep) => run({ storage: value });
const seen = (text: string): Step => ({ expect: { css: "#seen", text } });

async function problem(value: StorageStep, target = session): Promise<string> {
  try {
    await runIn(target, { storage: value }, 200);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the step to fail");
}

beforeAll(async () => {
  server = createServer((request, response) => {
    requests.push({
      url: request.url ?? "",
      cookie: request.headers.cookie ?? "",
    });
    response.writeHead(200, { "content-type": "text/html" }).end(html);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.closeAllConnections();
  server?.close();
});

beforeEach(async () => {
  requests = [];
  session = await webDriver.open(optionsFor(baseUrl));
});

afterEach(() => session?.close());

describe("before the first goto", () => {
  it("sets values that the page reads on its first load", async () => {
    await storage({ type: "localStorage", key: "a", value: "1", set: true });
    await storage({ type: "sessionStorage", key: "a", value: "2", set: true });
    await storage({ type: "cookie", key: "a", value: "3", set: true });
    expect(requests).toEqual([]);
    await run({ goto: "/" });
    await run(seen("1|2|a=3"));
    expect(requests[0]).toEqual({ url: "/", cookie: "a=3" });
  });

  it("does not set a value again after it was removed", async () => {
    await storage({ type: "localStorage", key: "a", value: "1", set: true });
    await run({ goto: "/" });
    await storage({ type: "localStorage", key: "a", remove: true });
    await run({ goto: "/again" });
    await run(seen("||"));
  });

  it("needs to know the site", async () => {
    const other = await webDriver.open(optionsFor());
    try {
      for (const type of ["localStorage", "cookie"] as const) {
        const set = { type, key: "a", value: "1", set: true } as StorageStep;
        expect(await problem(set, other)).toContain("ไม่รู้ว่าเป็นเว็บไหน");
      }
    } finally {
      await other.close();
    }
  });
});

describe.each(["localStorage", "sessionStorage", "cookie"] as const)(
  "%s",
  (type) => {
    const set = (key: string, value: string) =>
      storage({ type, key, value, set: true } as StorageStep);

    beforeEach(() => run({ goto: "/" }));

    it("checks a value, and tells the real one when it differs", async () => {
      await set("a", "cart-123");
      await storage({ type, key: "a", expect: { equals: "cart-123" } });
      await storage({ type, key: "a", expect: { contains: "123" } });
      await storage({ type, key: "a", expect: { exists: true } });
      await storage({ type, key: "b", expect: { exists: false } });
      const checks: [string, StorageStep][] = [
        [
          `${type} "a": คาดว่าเป็น "x" แต่เจอ "cart-123" (รอ 200 ms)`,
          { type, key: "a", expect: { equals: "x" } },
        ],
        [
          `${type} "a": คาดว่ามีคำว่า "x" แต่เจอ "cart-123" (รอ 200 ms)`,
          { type, key: "a", expect: { contains: "x" } },
        ],
        [
          `${type} "a": คาดว่าไม่มีค่า แต่เจอ "cart-123" (รอ 200 ms)`,
          { type, key: "a", expect: { exists: false } },
        ],
        [
          `${type} "b": คาดว่ามีค่า แต่ไม่พบ (รอ 200 ms)`,
          { type, key: "b", expect: { exists: true } },
        ],
        [
          `${type} "b": คาดว่าเป็น "x" แต่ไม่พบค่า (รอ 200 ms)`,
          { type, key: "b", expect: { equals: "x" } },
        ],
      ];
      for (const [message, check] of checks) {
        expect(await problem(check)).toBe(message);
      }
    });

    it("removes one value or all of them", async () => {
      await set("a", "1");
      await set("b", "2");
      await storage({ type, key: "a", remove: true });
      await storage({ type, key: "a", expect: { exists: false } });
      await storage({ type, key: "b", expect: { exists: true } });
      await storage({ type, clear: true });
      await storage({ type, key: "b", expect: { exists: false } });
    });

    it("does not reach the next test", async () => {
      await set("a", "1");
      const next = await webDriver.open(optionsFor(baseUrl));
      try {
        await runIn(next, { goto: "/" });
        await runIn(next, seen("||"));
      } finally {
        await next.close();
      }
    });
  },
);

describe("details", () => {
  it("waits for a value that the page stores late", async () => {
    await run({ goto: "/" });
    await storage({
      type: "localStorage",
      key: "late",
      expect: { equals: "มาแล้ว" },
    });
  });

  it("hides the value of a secret key and shortens a long one", async () => {
    const type = "localStorage";
    await run({ goto: "/" });
    await storage({ type, key: "access_token", value: "abc", set: true });
    await storage({ type, key: "a", value: "x".repeat(501), set: true });
    const expected = { equals: "wrong" };
    expect(
      await problem({ type, key: "access_token", expect: expected }),
    ).toContain('คาดว่าเป็น "••••" แต่เจอ "••••"');
    expect(await problem({ type, key: "a", expect: expected })).toContain(
      `"${"x".repeat(500)}…"`,
    );
  });

  it("keeps the domain, path and flags of a cookie", async () => {
    const cookie = { type: "cookie", value: "1", set: true } as const;
    await storage({ ...cookie, key: "a", httpOnly: true });
    await storage({ ...cookie, key: "deep", path: "/deep" });
    await storage({ ...cookie, key: "safe", secure: true });
    await storage({ ...cookie, key: "other", domain: ".example.com" });
    await run({ goto: "/" });
    const sendsSecureOverHttp = testedBrowser !== "webkit";
    await run(seen(sendsSecureOverHttp ? "||safe=1" : "||"));
    expect(requests.at(-1)?.cookie).toContain("a=1");
    expect(requests.at(-1)?.cookie).not.toContain("deep");
    await run({ goto: "/deep" });
    expect(requests.at(-1)?.cookie).toContain("deep=1");
    await run({ goto: "/" });
    for (const [key, exists] of [
      ["deep", true],
      ["safe", true],
      ["other", false],
    ] as const) {
      await storage({ type: "cookie", key, expect: { exists } });
    }
    await storage({ type: "cookie", key: "deep", remove: true });
    await storage({ type: "cookie", key: "deep", expect: { exists: false } });
  });

  it("sets a cookie, or explains that the browser refuses it", async () => {
    const cookie = { type: "cookie", key: "__Secure-a" } as const;
    const refused = await storage({ ...cookie, value: "1", set: true }).then(
      () => undefined,
      (error: Error) => error.message,
    );
    if (testedBrowser === "chromium") expect(refused).toBeDefined();
    if (refused) expect(refused).toContain('ตั้ง cookie "__Secure-a" ไม่ได้');
    else await storage({ ...cookie, expect: { exists: true } });
  });

  it("notices a cookie that the browser drops without an error", async () => {
    const page = {
      url: () => "https://a.example/",
      context: () => ({ addCookies: async () => {}, cookies: async () => [] }),
    } as unknown as Page;
    const clock = {} as StepClock;
    const cookie = { type: "cookie", key: "a", value: "1", set: true } as const;
    await expect(runStorage(page, cookie, clock, undefined)).rejects.toThrow(
      'ตั้ง cookie "a" ไม่ได้: browser ไม่รับค่านี้',
    );
  });
});
