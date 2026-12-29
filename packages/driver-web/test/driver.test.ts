import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type DriverSession,
  defaultSettings,
  type SessionOptions,
} from "@probevia/core";
import type { Step, StepProblem } from "@probevia/schema";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { newBrowserStepMs, testedBrowser } from "./tested-browser.js";

const slowReplyMs = 300;

let server: Server;
let root: string;
let options: SessionOptions;
let session: DriverSession;
let fallbacks: string[];
let attached: { name: string; png: Uint8Array }[] = [];

function sizeOf(png: Uint8Array) {
  const header = new DataView(png.buffer, png.byteOffset);
  return { width: header.getUint32(16), height: header.getUint32(20) };
}

beforeAll(async () => {
  const html = await readFile(join(import.meta.dirname, "page.html"));
  server = createServer((request, response) => {
    const reply = () =>
      response.writeHead(200, { "content-type": "text/html" }).end(html);
    if (request.url === "/slow") setTimeout(reply, slowReplyMs);
    else if (request.url !== "/never") reply();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  root = await mkdtemp(join(tmpdir(), "probevia-web-"));
  await writeFile(join(root, "note.txt"), "note");
  options = {
    testFile: join(root, "tests/form.probe.yaml"),
    browser: testedBrowser,
    baseUrl: `http://127.0.0.1:${port}`,
    config: {
      root,
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist: [],
      pools: {},
      settings: { ...defaultSettings, resultsDir: join(root, "results") },
    },
  };
  session = await webDriver.open(options);
  await step({ goto: "/warm-up" }, newBrowserStepMs);
}, 30_000);

afterAll(async () => {
  await session?.close();
  server?.closeAllConnections();
  server?.close();
  await rm(root, { recursive: true, force: true });
});

async function step(value: Step, timeoutMs = 2000): Promise<void> {
  await session.execute(value, {
    timeoutMs,
    signal: AbortSignal.timeout(timeoutMs),
    usedFallback: (locator) => fallbacks.push(locator),
    attachScreenshot: async (name, png) => {
      attached.push({ name, png });
    },
    saveValue: () => {},
    saveDownload: async () => {},
  });
}

async function problem(value: Step, timeoutMs = 200): Promise<string> {
  try {
    await step(value, timeoutMs);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the step to fail");
}

beforeEach(async () => {
  fallbacks = [];
  attached = [];
  await step({ goto: "/form?q=ก" });
});

const log = (text: string): Step => ({ expect: { css: "#log", text } });

describe("actions", () => {
  it("clicks, hovers and presses keys", async () => {
    await step({ hover: { role: "button", name: "ส่ง" } });
    await step(log("ชี้อยู่"));
    await step({ click: { text: "ส่ง", exact: true } });
    await step(log("ส่งแล้ว"));
    await step({ press: "Escape" });
    await step(log("กด Escape"));
  });

  it("double-clicks, which two clicks do not do", async () => {
    await step({ click: { css: "h1" } });
    await step({ click: { css: "h1" } });
    await step({ expect: { css: "#loaded", text: "" } });
    await step({ doubleClick: { css: "h1" } });
    await step({ expect: { css: "#loaded", text: "ดับเบิลคลิกแล้ว" } });
  });

  it("types, selects and presses inside a field", async () => {
    await step({ type: { into: { label: "อีเมล" }, text: "qa@example.com" } });
    await step({ press: { key: "End", into: { css: "[name=email]" } } });
    await step({ expect: { label: "อีเมล", value: "qa@example.com" } });
    await step({ select: { from: { label: "หัวข้อ" }, option: "แจ้งปัญหา" } });
    await step({ expect: { label: "หัวข้อ", value: { equals: "b" } } });
  });

  it("uploads files from the project folder", async () => {
    const into = { label: "ไฟล์แนบ" };
    await step({ upload: { into, files: "note.txt" } });
    await step(log("note.txt"));
    await step({ upload: { into, files: ["note.txt"] } });
    expect(await problem({ upload: { into, files: "none.txt" } })).toContain(
      "ไม่พบไฟล์",
    );
  });

  it("waits for a time or for an element", async () => {
    await step({ wait: "10ms" });
    await step({ wait: { for: { css: "#late" } } });
    await step({ wait: { for: { css: "#hidden" }, state: "hidden" } });
  });

  it("attaches screenshots of the window, the whole page and an element", async () => {
    await step({ screenshot: "a/b: c" });
    await step({ screenshot: { name: "เต็มหน้า", area: "fullPage" } });
    await step({
      screenshot: { name: "หัว", area: "element", element: { css: "h1" } },
    });
    expect(attached.map(({ name }) => name)).toEqual([
      "a/b: c",
      "เต็มหน้า",
      "หัว",
    ]);
    const [visible, full, heading] = attached.map(({ png }) => sizeOf(png));
    expect(full?.height).toBeGreaterThan(visible?.height ?? 0);
    expect(heading?.height).toBeLessThan(visible?.height ?? 0);
  });

  it("takes a screenshot of the page without a step", async () => {
    const options = { timeoutMs: 2000 };
    const now = await session.screenshot({ ...options, settleMs: 0 });
    const settled = await session.screenshot({ ...options, settleMs: 500 });
    expect(sizeOf(now)).toEqual(sizeOf(settled));
    const whole = await session.screenshot({
      ...options,
      settleMs: 0,
      fullPage: true,
    });
    expect(sizeOf(whole).height).toBeGreaterThan(sizeOf(now).height);
  });
});

describe("settling before a screenshot", () => {
  const timeTaken = async (settleMs: number) => {
    const started = performance.now();
    await session.screenshot({ timeoutMs: 2000, settleMs });
    return performance.now() - started;
  };

  it("waits for a request that the last step started", async () => {
    await step({ click: { css: "#load-slow" } });
    await timeTaken(2000);
    await step({ expect: { css: "#loaded", text: "โหลดแล้ว" } }, 100);
  });

  it("waits for a request that a double click started", async () => {
    await step({ doubleClick: { css: "#load-twice" } });
    await timeTaken(2000);
    await step({ expect: { css: "#loaded", text: "โหลดหลังดับเบิลคลิก" } }, 100);
  });

  it("gives up on a request that never ends, and only once", async () => {
    await step({ click: { css: "#load-never" } });
    expect(await timeTaken(400)).toBeGreaterThanOrEqual(395);
    expect(await timeTaken(5000)).toBeLessThan(2000);
  });
});

describe("locators", () => {
  it.each([
    [{ role: "button", name: "ส่ง" }],
    [{ role: "heading" }],
    [{ text: "หนึ่ง" }],
    [{ label: "อีเมล" }],
    [{ placeholder: "you@example.com" }],
    [{ testId: "item" }],
    [{ css: "#log ~ ul" }],
  ])("finds %j", async (locator) => {
    await step({ expect: { ...locator, count: { min: 1 } } });
  });

  it("uses a fallback and reports it", async () => {
    const fallback = [{ css: "#gone" }, { css: "#send" }];
    await step({ click: { testId: "send", fallback } });
    await step({
      expect: { testId: "log", text: "ส่งแล้ว", fallback: [{ css: "#log" }] },
    });
    expect(fallbacks).toEqual(['css "#send"', 'css "#log"']);
  });

  it("never takes another element for the name that a check looks for", async () => {
    const fallback = [{ css: "h1" }];
    const gone = { role: "heading", name: "ไม่มีหัวข้อนี้", fallback };
    const notFound = 'ไม่พบ element heading "ไม่มีหัวข้อนี้" (รอ 200 ms)';
    expect(await problem({ expect: { ...gone, visible: true } })).toBe(
      notFound,
    );
    expect(await problem({ expect: gone })).toBe(notFound);
    await step({ expect: { ...gone, hidden: true } });
    await step({ expect: { ...gone, count: 0 } });
    expect(fallbacks).toEqual([]);
  });

  it("prefers the primary locator when it appears a little late", async () => {
    await step({ hover: { css: "#late", fallback: [{ css: "h1" }] } }, 4000);
    expect(fallbacks).toEqual([]);
  });

  it("names every locator that was tried", async () => {
    const click = { testId: "x", fallback: [{ css: "#y" }] };
    expect(await problem({ click })).toBe(
      'ไม่พบ element testId "x" หรือ css "#y" (รอ 200 ms)',
    );
  });
});

describe("expect", () => {
  it.each<[string, Step]>([
    ["visible text", { expect: { text: "ทดสอบ" } }],
    ["collapsed text", { expect: { css: "h1", text: "หน้า ทดสอบ" } }],
    ["contained text", { expect: { css: "h1", text: { contains: "ทด" } } }],
    ["late text", { expect: { text: "มาช้า" } }],
    [
      "contained value",
      { expect: { css: "[readonly]", value: { contains: "คง" } } },
    ],
    ["visible", { expect: { css: "h1", visible: true } }],
    ["hidden", { expect: { css: "#hidden", hidden: true } }],
    ["exact count", { expect: { testId: "item", count: 2 } }],
    ["no elements", { expect: { testId: "none", count: 0 } }],
    ["maximum count", { expect: { testId: "item", count: { max: 2 } } }],
    ["url path", { expect: { url: "/form?q=ก" } }],
    ["equal url", { expect: { url: { equals: "/form?q=ก" } } }],
    ["contained url", { expect: { url: { contains: "?q=ก" } } }],
    ["url pattern", { expect: { url: { matches: "q=.$" } } }],
  ])("passes for %s", async (_name, value) => {
    await step(value);
  });

  it.each<[string, Step]>([
    [
      'คาดว่ามีคำว่า "x" แต่เจอ "หน้า ทดสอบ"',
      { expect: { css: "h1", text: { contains: "x" } } },
    ],
    ['คาดว่าเป็น "x" แต่เจอ "คงที่"', { expect: { css: "[readonly]", value: "x" } }],
    ["เจอ 2 element", { expect: { testId: "item", text: "หนึ่ง" } }],
    ["เจอ 2 element", { expect: { testId: "item", value: "หนึ่ง" } }],
    ["ไม่พบ element", { expect: { testId: "none", text: "x" } }],
    ["ถูกซ่อนอยู่", { expect: { css: "#hidden", visible: true } }],
    ["ยังเห็นอยู่", { expect: { css: "h1", hidden: true } }],
    ["คาดว่ามี 3 รายการ แต่เจอ 2", { expect: { testId: "item", count: 3 } }],
    [
      "อย่างน้อย 3 และ ไม่เกิน 4 รายการ",
      { expect: { testId: "item", count: { min: 3, max: 4 } } },
    ],
    ['คาดว่า URL เป็น "x:"', { expect: { url: "x:" } }],
    ['URL มี "x"', { expect: { url: { contains: "x" } } }],
    ["ตรงกับ /x/", { expect: { url: { matches: "x" } } }],
  ])("fails with %s", async (message, value) => {
    expect(await problem(value)).toContain(message);
  });

  it("copes with a url that cannot be decoded", async () => {
    await step({ goto: "/%E0" });
    await step({ expect: { url: { contains: "%E0" } } });
  });
});

describe("problems", () => {
  it.each<[StepProblem, Step]>([
    [
      { kind: "notFound", expected: 'css "#gone"' },
      { click: { css: "#gone" } },
    ],
    [{ kind: "severalFound", actual: "2" }, { click: { testId: "item" } }],
    [{ kind: "blocked" }, { click: { css: "#covered" } }],
    [{ kind: "blocked" }, { expect: { css: "#hidden", visible: true } }],
    [{ kind: "stillVisible" }, { expect: { css: "h1", hidden: true } }],
    [
      { kind: "text", expected: "x", actual: "หน้า ทดสอบ" },
      { expect: { css: "h1", text: "x" } },
    ],
    [
      { kind: "value", expected: "x", actual: "คงที่" },
      { expect: { css: "[readonly]", value: { contains: "x" } } },
    ],
    [
      { kind: "count", expected: "3–∞", actual: "2" },
      { expect: { testId: "item", count: { min: 3 } } },
    ],
    [
      { kind: "count", expected: "0–1", actual: "2" },
      { expect: { testId: "item", count: { max: 1 } } },
    ],
  ])("tells %j", async (expected, value) => {
    await expect(step(value, 700)).rejects.toMatchObject({
      problem: expected,
    });
  });

  it("tells the page it is on", async () => {
    await expect(
      step({ expect: { url: { matches: "checkout$" } } }, 200),
    ).rejects.toMatchObject({
      problem: {
        kind: "url",
        expected: "/checkout$/",
        actual: expect.stringContaining("/form?q=ก"),
      },
    });
  });
});

describe("clear errors", () => {
  it.each<[string, Step]>([
    ["element อื่นบัง", { click: { css: "#covered" } }],
    ["ถูกซ่อนอยู่", { click: { css: "#hidden" } }],
    ["ปิดใช้งาน", { click: { text: "ปิดอยู่" } }],
    ["แก้ไขไม่ได้", { type: { into: { css: "[readonly]" }, text: "x" } }],
    ["ไม่มีตัวเลือกนี้", { select: { from: { css: "select" }, option: "x" } }],
    ["เจอ 2 element", { click: { testId: "item" } }],
    ["กด Nope ไม่ได้", { press: "Nope" }],
    ['step "shell" ยัง run ไม่ได้', { shell: { run: "true" } }],
  ])("says %s", async (message, value) => {
    expect(await problem(value, 700)).toContain(message);
  });
});

it("starts every test with empty storage, and explains a dead site", async () => {
  const visits = (text: string): Step => ({
    expect: { css: "#visits", text },
  });
  const other = await webDriver.open(options);
  const inOther = (value: Step) =>
    other.execute(value, {
      timeoutMs: newBrowserStepMs,
      signal: AbortSignal.timeout(newBrowserStepMs),
      usedFallback: () => {},
      attachScreenshot: async () => {},
      saveValue: () => {},
      saveDownload: async () => {},
    });
  try {
    await inOther({ goto: "/form" });
    await inOther(visits("1"));
    expect(await problem(visits("1"))).toContain("แต่เจอ");
    await expect(
      inOther({ goto: "http://127.0.0.1:1/" }),
    ).rejects.toMatchObject({
      message: expect.stringContaining("เปิด http://127.0.0.1:1/ ไม่ได้"),
      problem: { kind: "unreachable", expected: "http://127.0.0.1:1/" },
    });
  } finally {
    await other.close();
  }
}, 30_000);
