import { EventEmitter } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  type SessionOptions,
} from "@probevia/core";
import type { Step } from "@probevia/schema";
import {
  type BrowserContext,
  chromium,
  firefox,
  type Page,
  webkit,
} from "playwright-core";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { Dialogs } from "../src/dialogs.js";
import { webDriver } from "../src/index.js";
import { StepRunner } from "../src/steps.js";
import { Tabs } from "../src/tabs.js";
import {
  newBrowserStepMs,
  newBrowserTestMs,
  testedBrowser,
} from "./tested-browser.js";

const pages: Record<string, string> = {
  "/": `<h1>ร้านค้า</h1>
<button onclick="say(confirm('ลบสินค้า  3 ชิ้น?') ? 'ลบแล้ว' : 'ไม่ลบ')">ลบ</button>
<button onclick="say('ชื่อ ' + prompt('ชื่อใหม่', 'เดิม'))">เปลี่ยนชื่อ</button>
<button onclick="say(confirm('แน่ใจ') && confirm('แน่ใจจริงไหม') ? 'ครบสอง' : 'ไม่ครบ')">ถามสองครั้ง</button>
<button onclick="setTimeout(() => say(confirm('ช้า') ? 'ตกลงช้า' : 'ยกเลิกช้า'), 300)">ถามช้า</button>
<button onclick="say('เงียบ')">ไม่ถาม</button>
<a href="/terms" target="_blank">เงื่อนไข</a>
<a href="/terms" target="_blank" rel="noopener noreferrer">เงื่อนไขแบบปลอดภัย</a>
<button onclick="setTimeout(() => window.open('/pay'), 300)">จ่ายเงิน</button>
<button onclick="window.open('/closing')">ปิดเอง</button>
<output id="said"></output>
<p id="order">เลขที่คำสั่งซื้อ:  #A-1042  วันนี้</p>
<p id="late"></p><p id="empty"></p>
<input aria-label="คูปอง" value="SAVE10"><input type="password" aria-label="รหัส" value="secret-1">
<script>const say = (text) => { said.textContent = text };
setTimeout(() => { late.textContent = 'รหัส 77' }, 400)</script>`,
  "/leave": `<h1>ร่าง</h1><input aria-label="หัวข้อ">
<script>addEventListener("beforeunload", (event) => event.preventDefault())</script>`,
  "/terms": "<h1>เงื่อนไขการใช้งาน</h1><p>ข้อ 1</p>",
  "/leaving": `<p id="going"></p>
<script>setTimeout(() => going.remove(), 300)</script>`,
  "/closing": `<h1>กำลังปิด</h1><p id="none"></p>
<script>setTimeout(() => window.close(), 600)</script>`,
  "/pay": `<h1>ชำระเงิน</h1><button onclick="window.close()">ยืนยัน</button>
<p ondblclick="window.close()">ปิดเมื่อดับเบิลคลิก</p>
<script>addEventListener("keydown", ({ key }) => key === "Escape" && window.close())</script>`,
};

let server: Server;
let session: DriverSession;
let saved: Record<string, string>;

beforeAll(async () => {
  server = createServer((request, response) => {
    response
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(`<!doctype html>${pages[request.url ?? "/"] ?? ""}`);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  session = await webDriver.open({
    testFile: "test",
    browser: testedBrowser,
    baseUrl: `http://127.0.0.1:${port}`,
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
  await run({ goto: "/" }, newBrowserStepMs);
}, 30_000);

afterAll(async () => {
  await session?.close();
  server?.closeAllConnections();
  server?.close();
});

beforeEach(async () => {
  saved = {};
  await run({ tab: 1 }, { goto: "/" });
});

async function run(...items: (Step | number)[]): Promise<void> {
  const timeoutMs = items.find((item) => typeof item === "number") ?? 5000;
  for (const step of items) {
    if (typeof step === "number") continue;
    await session.execute(step, {
      timeoutMs,
      signal: AbortSignal.timeout(timeoutMs),
      usedFallback: () => {},
      attachScreenshot: async () => {},
      saveValue: (name, value) => {
        saved[name] = value;
      },
      saveDownload: async () => {},
    });
  }
}

const click = (name: string): Step => ({ click: { role: "button", name } });
const link = (name: string): Step => ({
  click: { role: "link", name, exact: true },
});
const said = (text: string): Step => ({ expect: { css: "#said", text } });
const heading = (name: string): Step => ({ expect: { role: "heading", name } });

it("accepts or dismisses the dialog that the next step opens", async () => {
  await run({ dialog: "accept" }, click("ลบ"), said("ลบแล้ว"));
  await run({ dialog: "dismiss" }, click("ลบ"), said("ไม่ลบ"));
  await run({ dialog: "accept" }, click("ลบ"), said("ลบแล้ว"));
  await run(click("ลบ"), said("ไม่ลบ"));
});

it("fills in a prompt, and keeps its value when no text is given", async () => {
  await run(
    { dialog: { answer: "accept", text: "ใหม่" } },
    click("เปลี่ยนชื่อ"),
    said("ชื่อ ใหม่"),
  );
  await run({ dialog: "accept" }, click("เปลี่ยนชื่อ"), said("ชื่อ เดิม"));
});

it("answers two dialogs of one step in order, and one that comes late", async () => {
  await run(
    { dialog: { answer: "accept", message: "แน่ใจ" } },
    { dialog: { answer: "accept", message: { contains: "จริงไหม" } } },
    click("ถามสองครั้ง"),
    said("ครบสอง"),
  );
  await run({ dialog: "accept" }, click("ถามช้า"), said("ตกลงช้า"));
});

it("checks what the dialog says, and dismisses it when it is wrong", async () => {
  await run(
    { dialog: { answer: "accept", message: "ลบสินค้า 3 ชิ้น?" } },
    click("ลบ"),
    said("ลบแล้ว"),
  );
  await run({ dialog: { answer: "accept", message: "ลบทั้งหมด?" } });
  await expect(run(click("ลบ"))).rejects.toMatchObject({
    message: 'กล่องข้อความ: คาดว่าเป็น "ลบทั้งหมด?" แต่เจอ "ลบสินค้า 3 ชิ้น?"',
    problem: { kind: "dialog", expected: "ลบทั้งหมด?" },
  });
  await run(said("ไม่ลบ"));
});

it("fails the step that opens no dialog, and does not wait for it again", async () => {
  await run({ dialog: "accept" });
  await expect(run(400, click("ไม่ถาม"))).rejects.toThrow(
    "เว็บไม่ได้เปิดกล่องข้อความหลัง step นี้ (รอ 400 ms)",
  );
  await run(click("ไม่ถาม"), click("ลบ"), said("ไม่ลบ"));
});

it("leaves a page that asks to stay", async () => {
  await run(
    { goto: "/leave" },
    { type: { into: { label: "หัวข้อ" }, text: "a" } },
    { goto: "/" },
    heading("ร้านค้า"),
  );
});

it("suggests locators and reads a snapshot in the current tab", async () => {
  await run(link("เงื่อนไข"), { tab: 2 }, heading("เงื่อนไขการใช้งาน"));
  const { lines, url } = (await session.snapshot?.({
    maxTokens: 500,
    from: 0,
  })) ?? { lines: [], url: "" };
  expect(url).toContain("/terms");
  expect(lines.join()).toContain("เงื่อนไขการใช้งาน");
  expect(await session.suggestLocators?.({ css: "h1" }, 1000)).toContainEqual({
    role: "heading",
    name: "เงื่อนไขการใช้งาน",
  });
  await run({ tab: "close" });
});

it("works in a new tab and comes back", async () => {
  await run(
    link("เงื่อนไข"),
    { tab: 2 },
    heading("เงื่อนไขการใช้งาน"),
    { expect: { url: { contains: "/terms" } } },
    { tab: 1 },
    heading("ร้านค้า"),
    { tab: 2 },
    { tab: "close" },
    heading("ร้านค้า"),
    link("เงื่อนไขแบบปลอดภัย"),
    { tab: 2 },
    heading("เงื่อนไขการใช้งาน"),
  );
  const png = await session.screenshot({ timeoutMs: 5000, settleMs: 500 });
  expect(png.length).toBeGreaterThan(100);
  await run({ tab: "close" });
});

it(
  "waits for a tab that opens late, and returns when it closes itself",
  async () => {
    await run(click("จ่ายเงิน"), { tab: 2 }, heading("ชำระเงิน"), click("ยืนยัน"));
    await run({ tab: 1 }, heading("ร้านค้า"));
    await run(
      click("จ่ายเงิน"),
      { tab: 2 },
      {
        press: { key: "Enter", into: { role: "button", name: "ยืนยัน" } },
      },
    );
    await run(heading("ร้านค้า"));
    await run(
      click("จ่ายเงิน"),
      { tab: 2 },
      { doubleClick: { text: "ปิดเมื่อดับเบิลคลิก" } },
      heading("ร้านค้า"),
    );
    await run(click("จ่ายเงิน"), { tab: 2 }, heading("ชำระเงิน"));
    await run({ press: "Escape" }, heading("ร้านค้า"));
    await expect(run(300, { tab: 2 })).rejects.toThrow(
      "ไม่มีแท็บที่ 2 ตอนนี้เปิดอยู่ 1 แท็บ",
    );
    await expect(run({ tab: "close" })).rejects.toThrow("เหลือแท็บเดียว");
  },
  newBrowserTestMs,
);

async function withTwoTabs(
  use: (tabs: Tabs, first: Page, second: Page) => Promise<void>,
): Promise<void> {
  const browser = await { chromium, firefox, webkit }[testedBrowser].launch();
  try {
    const context = await browser.newContext();
    const first = await context.newPage();
    const tabs = new Tabs(first);
    const second = await context.newPage();
    tabs.visit(second);
    await use(tabs, first, second);
  } finally {
    await browser.close();
  }
}

const runIn = (tabs: Tabs, step: Step) =>
  new StepRunner(tabs, {} as SessionOptions).execute(step, {
    timeoutMs: 5000,
    signal: AbortSignal.timeout(5000),
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
  });

it(
  "accepts a key that closes the tab before the browser says so",
  () =>
    withTwoTabs(async (tabs, first, second) => {
      vi.spyOn(second.keyboard, "press").mockImplementation(async () => {
        setTimeout(() => second.close(), 50);
        throw new Error("Protocol error (Input.dispatchKeyEvent): Page closed");
      });
      await runIn(tabs, { press: "Escape" });
      expect(tabs.open).toEqual([first]);
    }),
  newBrowserTestMs,
);

it(
  "closes a tab even when the browser cannot bring the other one to the front",
  () =>
    withTwoTabs(async (tabs, first) => {
      const show = vi
        .spyOn(first, "bringToFront")
        .mockRejectedValue(new Error("page.bringToFront: Target crashed"));
      await runIn(tabs, { tab: "close" });
      expect(show).toHaveBeenCalledOnce();
      expect(tabs.current).toBe(first);
    }),
  newBrowserTestMs,
);

it("ignores a dialog that is gone before its answer", async () => {
  const context = new EventEmitter();
  new Dialogs(context as unknown as BrowserContext);
  const dismiss = vi.fn().mockRejectedValue(new Error("No dialog is showing"));
  context.emit("dialog", { type: () => "alert", dismiss });
  await expect
    .poll(() => dismiss.mock.settledResults[0]?.type)
    .toBe("rejected");
});

it("keeps the reason of a failed read when the element goes away", async () => {
  await run({ goto: "/leaving" });
  await expect(
    run(800, { read: { from: { css: "#going" }, saveAs: "x" } }),
  ).rejects.toThrow("ไม่มีข้อความให้เก็บ");
});

it.each<[string, Step]>([
  ["looks for an element", heading("ร้านค้า")],
  ["checks the address", { expect: { url: { matches: "/$" } } }],
  ["reads a value", { read: { from: { css: "#order" }, saveAs: "order" } }],
  ["clicks", click("ไม่ถาม")],
])(
  "goes on in the tab before when the tab closes while a step %s",
  async (_, step) => {
    await run(click("ปิดเอง"), { tab: 2 }, heading("กำลังปิด"));
    await run(step);
    await run(heading("ร้านค้า"));
  },
  newBrowserTestMs,
);

it("reads text, a field and a part of a text", async () => {
  await run(
    { read: { from: { css: "#order" }, saveAs: "all" } },
    { read: { from: { css: "#order" }, saveAs: "order", match: "#(\\S+)" } },
    { read: { from: { css: "#order" }, saveAs: "digits", match: "[0-9]+" } },
    { read: { from: { label: "คูปอง" }, saveAs: "coupon" } },
    { read: { from: { css: "#late" }, saveAs: "late", match: "[0-9]+" } },
  );
  expect(saved).toEqual({
    all: "เลขที่คำสั่งซื้อ: #A-1042 วันนี้",
    order: "A-1042",
    digits: "1042",
    coupon: "SAVE10",
    late: "77",
  });
});

it("says why there is nothing to read, and never reads a password", async () => {
  const read = (css: string, match?: string) =>
    run(300, {
      read: { from: { css }, saveAs: "x", ...(match ? { match } : {}) },
    });
  await expect(read("#empty")).rejects.toThrow("ไม่มีข้อความให้เก็บ");
  await expect(read("#order", "B-[0-9]+")).rejects.toThrow(
    'ไม่พบส่วนที่ตรงกับ /B-[0-9]+/ ใน "เลขที่คำสั่งซื้อ: #A-1042 วันนี้"',
  );
  await expect(read("[type=password]")).rejects.toThrow("ช่องรหัสผ่าน");
  expect(saved).toEqual({});
});
