import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  defaultSettings,
  type NamedElement,
  type PickedElement,
  type UserAction,
  type WatchedSession,
  type WatchProblem,
} from "@probevia/core";
import { type ElementKind, elementKinds, type Step } from "@probevia/schema";
import {
  type Browser,
  chromium,
  firefox,
  type Page,
  webkit,
} from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { webDriver } from "../src/index.js";
import {
  newBrowserStepMs,
  newBrowserTestMs,
  testedBrowser,
} from "./tested-browser.js";

const page = (title: string, body: string) =>
  `<!doctype html><html lang="th"><meta charset="utf-8"><title>${title}</title><main>${body}</main></html>`;

const pages: Record<string, string> = {
  "/": page(
    "ร้าน",
    `<h1>ร้านค้า</h1>
<form action="/search"><input type="search" name="q" placeholder="ค้นหาสินค้า" data-testid="search">
<button><svg width="20" height="20"><rect width="20" height="20"/></svg> ค้นหา</button></form>
<label>จังหวัด <select><option value="1">เชียงใหม่<option value="2">Nan</select></label>
<label><input type="checkbox"> รับข่าว</label>
<label>รหัสผ่าน <input type="password"></label>
<label>ไฟล์แนบ <input type="file"></label>
<textarea aria-label="ข้อความ"></textarea>
<div contenteditable role="textbox" aria-label="โน้ต">จดไว้</div>
<button type="button" onclick="document.title='กดแล้ว'">กดนับ</button>
<button type="button" disabled>ปิดอยู่</button>
<button type="button" class="same">ซื้อ</button><button type="button" class="same">ซื้อ</button>
<a href="/other" target="_blank">แท็บใหม่</a>
<a href="/other" target="_blank" rel="noopener noreferrer">แท็บปลอดภัย</a>
<button type="button" onclick="document.title=prompt('ชื่อใหม่','เดิม')">เปลี่ยนชื่อ</button>
<button type="button" onclick="confirm('แน่ใจไหม')">ลบ</button>
<iframe name="pay" srcdoc="<button onclick=&quot;this.textContent='จ่ายแล้ว'&quot;>จ่ายเงิน</button>"></iframe>`,
  ),
  "/search": page("ผลการค้นหา", "<h2>ผลการค้นหา</h2>"),
  "/moving": page(
    "ขยับ",
    `<style>@keyframes go { to { transform: translateX(3px) } } .go { animation: go .2s infinite alternate }</style>
<button class="go" onclick="document.title='โดนแล้ว'">ขยับตลอด</button>
<iframe srcdoc="<style>@keyframes go { to { transform: translateX(3px) } } button { animation: go .2s infinite alternate }</style><button onclick=&quot;this.textContent='โดน'&quot;>ข้างใน</button>"></iframe>
<p hidden>ซ่อน</p><p hidden>ซ่อน</p>`,
  ),
  "/other": page("อื่น", "<p>หน้าอื่น</p><button>ในแท็บ</button>"),
};

const labels = Object.fromEntries(
  elementKinds.map((kind) => [kind, `<${kind}>`]),
) as Record<ElementKind, string>;

let server: Server;
let baseUrl: string;
let browser: Browser | undefined;
let session: WatchedSession;

beforeAll(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    response
      .writeHead(200, { "content-type": "text/html" })
      .end(pages[pathname] ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await session?.close();
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const eventually = (check: () => void | Promise<void>) =>
  vi.waitFor(check, { timeout: newBrowserStepMs });

async function watch() {
  const type = { chromium, firefox, webkit }[testedBrowser];
  const launch = type.launch.bind(type);
  vi.spyOn(type, "launch").mockImplementation(async (options) => {
    browser = await launch(options);
    return browser;
  });
  const actions: UserAction[] = [];
  const pointed: (NamedElement | undefined)[] = [];
  const picked: (PickedElement | undefined)[] = [];
  const problems: WatchProblem[] = [];
  const closed = vi.fn();
  if (!webDriver.watch) throw new Error("cannot watch");
  session = await webDriver.watch({
    testFile: "test",
    browser: testedBrowser,
    headed: false,
    baseUrl,
    config: {
      root: ".",
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist: [],
      pools: {},
      settings: defaultSettings,
    },
    labels,
    events: {
      action: (action) => actions.push(action),
      pointed: (element) => pointed.push(element),
      picked: (element) => picked.push(element),
      problem: (problem) => problems.push(problem),
      closed,
    },
  });
  await perform({ goto: "/" });
  const user = browser?.contexts()[0]?.pages()[0] as Page;
  const clickAt = async (selector: string, target = user.locator(selector)) => {
    const box = await target.boundingBox();
    if (!box) throw new Error(`${selector} is not visible`);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await user.mouse.move(x, y);
    await user.mouse.click(x, y);
  };
  const kinds = () =>
    actions.map((action) =>
      "element" in action && action.element
        ? `${action.type} ${action.element.kind} ${action.element.name}`
        : action.type,
    );
  return {
    actions,
    clickAt,
    closed,
    kinds,
    picked,
    pointed,
    problems,
    user,
  };
}

const perform = (step: Step) =>
  session.execute(step, {
    signal: AbortSignal.timeout(5000),
    timeoutMs: 5000,
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
  });

it(
  "turns a search into typing and one click, with locators that work",
  async () => {
    const { actions, clickAt, kinds, user } = await watch();
    await session.setMode("record");
    await clickAt("[name=q]");
    await user.keyboard.type("หูฟัง");
    await clickAt("form button svg");
    await user.waitForURL("**/search?q=*");
    await session.setMode("off");
    expect(kinds()).toEqual([
      ...Array(5).fill("type field ค้นหาสินค้า"),
      "click button ค้นหา",
    ]);
    const typed = actions[4];
    if (typed?.type !== "type") throw new Error("not typed");
    expect(typed.text).toBe("หูฟัง");
    expect(typed.element.locators).toEqual([
      { role: "searchbox", name: "ค้นหาสินค้า" },
      { placeholder: "ค้นหาสินค้า" },
      { testId: "search" },
      { css: 'input[name="q"]' },
    ]);
    expect(typed.element.picture?.length).toBeGreaterThan(100);
    expect(
      new Set(actions.map((item) => "field" in item && item.field)).size,
    ).toBe(2);
  },
  newBrowserTestMs,
);

it(
  "records Enter, a list, a checkbox and text that holds more lines",
  async () => {
    const { actions, clickAt, kinds, user } = await watch();
    await session.setMode("record");
    await user.locator("select").focus();
    await user.keyboard.press("n");
    await user.locator("select").evaluate(() => {});
    const checkbox = user.locator("input[type=checkbox]");
    await clickAt("input[type=checkbox]");
    await eventually(async () => expect(await checkbox.isChecked()).toBe(true));
    await clickAt("text=รับข่าว");
    await eventually(async () =>
      expect(await checkbox.isChecked()).toBe(false),
    );
    await clickAt("textarea");
    await user.keyboard.press("Enter");
    await clickAt("[name=q]");
    await user.keyboard.press("Enter");
    await user.waitForURL("**/search?q=");
    await session.setMode("off");
    const relevant = kinds().filter((kind) => !kind.startsWith("select"));
    expect(relevant).toEqual([
      "click checkbox รับข่าว",
      "click checkbox รับข่าว",
      "type field ข้อความ",
      "press field ค้นหาสินค้า",
    ]);
    expect(actions.at(-1)).toMatchObject({ key: "Enter" });
  },
  newBrowserTestMs,
);

it(
  "records the label of the chosen option",
  async () => {
    const { actions, user } = await watch();
    await session.setMode("record");
    await user.locator("select").focus();
    await user.keyboard.press("n");
    await eventually(() =>
      expect(actions).toMatchObject([
        { type: "select", options: ["Nan"], element: { kind: "select" } },
      ]),
    );
  },
  newBrowserTestMs,
);

it(
  "never reads a password, and says what it cannot record",
  async () => {
    const { actions, clickAt, problems, user } = await watch();
    await session.setMode("record");
    await clickAt("input[type=password]");
    await user.keyboard.type("secret-1");
    await user.setInputFiles("input[type=file]", {
      name: "a.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("a"),
    });
    await user.context().newPage();
    await eventually(() => expect(problems).toContain("newTab"));
    await session.setMode("off");
    expect(JSON.stringify(actions)).not.toContain("secret");
    expect(actions[0]).toMatchObject({
      type: "type",
      password: true,
      text: "",
    });
  },
  newBrowserTestMs,
);

it.runIf(testedBrowser === "chromium")(
  "leaves a dialog to the user, and records the answer",
  async () => {
    const { actions, clickAt, problems, user } = await watch();
    await session.setMode("record");
    const cdp = await user.context().newCDPSession(user);
    await cdp.send("Page.enable");
    const answer = async (accept: boolean, promptText?: string) => {
      const opened = new Promise((done) =>
        cdp.once("Page.javascriptDialogOpening", done),
      );
      await opened;
      await cdp.send("Page.handleJavaScriptDialog", { accept, promptText });
    };
    const last = () =>
      actions.filter((action) => action.type === "dialog").at(-1);
    await Promise.all([answer(true), clickAt("text=ลบ")]);
    await eventually(() =>
      expect(last()).toEqual({ type: "dialog", accepted: true }),
    );
    await Promise.all([answer(false), clickAt("text=ลบ")]);
    await eventually(() =>
      expect(last()).toEqual({ type: "dialog", accepted: false }),
    );
    await Promise.all([answer(true, "ใหม่"), clickAt("text=เปลี่ยนชื่อ")]);
    await eventually(() =>
      expect(last()).toEqual({ type: "dialog", accepted: true, text: "ใหม่" }),
    );
    expect(await user.title()).toBe("ใหม่");
    expect(problems).toEqual([]);
    await clickAt("text=ลบ");
    await session.setMode("off");
    await clickAt("text=กดนับ");
    expect(await user.title()).toBe("กดแล้ว");
  },
  newBrowserTestMs,
);

it.runIf(testedBrowser !== "chromium")(
  "says that it cannot record a dialog",
  async () => {
    const { clickAt, problems } = await watch();
    await session.setMode("record");
    await clickAt("text=ลบ");
    await eventually(() => expect(problems).toEqual(["dialog"]));
  },
  newBrowserTestMs,
);

it.each(["แท็บใหม่", "แท็บปลอดภัย"])(
  "records work in a tab that the page opened: %s",
  async (name) => {
    const { clickAt, closed, kinds, problems, user } = await watch();
    await session.setMode("record");
    const opened = user.context().waitForEvent("page");
    await clickAt(`text=${name}`);
    const other = await opened;
    const button = other.locator("button");
    await eventually(async () => {
      await button.click({ timeout: 1000 });
      expect(kinds()).toContain("click button ในแท็บ");
    });
    await clickAt("text=กดนับ");
    await eventually(() =>
      expect([...new Set(kinds())]).toEqual([
        `click link ${name}`,
        "tab",
        "click button ในแท็บ",
        "click button กดนับ",
      ]),
    );
    expect(problems).toEqual([]);
    await user.close();
    expect(closed).not.toHaveBeenCalled();
    await other.close();
    await eventually(() => expect(closed).toHaveBeenCalledOnce());
  },
  newBrowserTestMs,
);

it(
  "lets every action through while paused",
  async () => {
    const { actions, clickAt, user } = await watch();
    await session.setMode("record");
    await session.setMode("off");
    await clickAt("text=กดนับ");
    expect(await user.title()).toBe("กดแล้ว");
    await clickAt("form button");
    await user.waitForURL("**/search?q=");
    expect(actions).toEqual([]);
    await session.setMode("record");
    await clickAt("h2");
    await eventually(() => expect(actions).toHaveLength(1));
  },
  newBrowserTestMs,
);

it(
  "records an address the user opened, not a page the site opened",
  async () => {
    const { actions, clickAt, user } = await watch();
    await session.setMode("record");
    await clickAt("form button");
    await user.waitForURL("**/search?q=");
    await user.goto(`${baseUrl}/other`);
    await eventually(() => expect(actions.at(-1)?.type).toBe("goto"));
    expect(actions).toMatchObject([
      { type: "click" },
      { type: "goto", url: `${baseUrl}/other` },
    ]);
  },
  newBrowserTestMs,
);

it(
  "points at an element and picks it without pressing it",
  async () => {
    const { actions, clickAt, picked, pointed, user } = await watch();
    await session.setMode("pick");
    await clickAt("text=กดนับ");
    await eventually(() => expect(picked).toHaveLength(1));
    await session.setMode("record");
    expect(await user.title()).toBe("ร้าน");
    expect(picked[0]).toMatchObject({
      kind: "button",
      name: "กดนับ",
      text: "กดนับ",
      visible: true,
      enabled: true,
      locators: [{ role: "button", name: "กดนับ" }, { text: "กดนับ" }, {}],
    });
    await eventually(() => expect(pointed.at(-1)).toBeUndefined());
    await session.setMode("pick");
    await user.locator("text=ปิดอยู่").hover({ force: true });
    await eventually(() =>
      expect(pointed.at(-1)).toEqual({ kind: "button", name: "ปิดอยู่" }),
    );
    await user.keyboard.press("Escape");
    await eventually(() => expect(picked).toHaveLength(2));
    expect(picked[1]).toBeUndefined();
    expect(actions).toEqual([]);
  },
  newBrowserTestMs,
);

it(
  "picks and records inside an iframe, with a locator that a step can use",
  async () => {
    const { actions, clickAt, picked, user } = await watch();
    const inside = user.frameLocator("iframe").locator("button");
    await session.setMode("pick");
    await clickAt("pay", inside);
    await eventually(() => expect(picked).toHaveLength(1));
    const [locator] = picked[0]?.locators ?? [];
    expect(locator).toEqual({
      role: "button",
      name: "จ่ายเงิน",
      frame: 'iframe[name="pay"]',
    });
    await session.setMode("record");
    await clickAt("pay", inside);
    await eventually(() => expect(actions).toHaveLength(1));
    await session.setMode("off");
    expect(await inside.textContent()).toBe("จ่ายแล้ว");
    await perform({
      expect: {
        role: "button",
        name: "จ่ายแล้ว",
        frame: 'iframe[name="pay"]',
        visible: true,
      },
    });
  },
  newBrowserTestMs,
);

it(
  "reads the value of a field it picks, but not a password",
  async () => {
    const { clickAt, picked, user } = await watch();
    await user.locator("[name=q]").fill("หมวก");
    await user.locator("[type=password]").fill("secret-1");
    for (const selector of [
      "[name=q]",
      "[type=password]",
      "[contenteditable]",
    ]) {
      const before = picked.length;
      await session.setMode("pick");
      await clickAt(selector);
      await eventually(() => expect(picked).toHaveLength(before + 1));
    }
    expect(picked[0]).toMatchObject({ kind: "field", value: "หมวก", text: "" });
    expect(picked[1]).not.toHaveProperty("value");
    expect(picked[2]).toMatchObject({ kind: "field", text: "จดไว้" });
    expect(picked[2]).not.toHaveProperty("value");
    expect(JSON.stringify(picked)).not.toContain("secret");
  },
  newBrowserTestMs,
);

it(
  "records Escape that no field has, and presses an element that never rests",
  async () => {
    const { actions, clickAt, problems, user } = await watch();
    await perform({ goto: "/moving" });
    await session.setMode("record");
    await user.keyboard.press("Escape");
    await clickAt(".go");
    await eventually(async () => expect(await user.title()).toBe("โดนแล้ว"));
    const inside = user.frameLocator("iframe").locator("button");
    await clickAt("inside", inside);
    await eventually(async () =>
      expect(await inside.textContent()).toBe("โดน"),
    );
    expect(actions).toMatchObject([
      { type: "press", key: "Escape" },
      { type: "click", element: { name: "ขยับตลอด" } },
      { type: "click", element: { name: "ข้างใน" } },
    ]);
    expect(problems).toContain("blockedClick");
    expect(await session.tryLocator({ css: "p[hidden]" })).toEqual({
      count: 2,
      better: [],
    });
  },
  newBrowserTestMs,
);

it(
  "counts matches like a step does and offers a more specific locator",
  async () => {
    const { clickAt, picked, user } = await watch();
    expect(await session.tryLocator({ text: "กดนับ" })).toEqual({
      count: 1,
      better: [],
    });
    expect(await session.tryLocator({ text: "ไม่มี" })).toEqual({
      count: 0,
      better: [],
    });
    const first = await session.tryLocator({ role: "button", name: "ซื้อ" });
    expect(first.count).toBe(2);
    expect(first.better).toHaveLength(1);
    await session.setMode("pick");
    await clickAt("second", user.locator(".same").nth(1));
    await eventually(() => expect(picked).toHaveLength(1));
    const second = await session.tryLocator({ role: "button", name: "ซื้อ" });
    expect(second.better).toEqual(picked[0]?.locators);
    expect(second.better).not.toEqual(first.better);
  },
  newBrowserTestMs,
);

it(
  "highlights what the mouse points at within 50 ms",
  async () => {
    const { user } = await watch();
    await session.setMode("pick");
    const boxes = await Promise.all(
      ["h1", "[name=q]", "textarea", "text=กดนับ"].map((selector) =>
        user.locator(selector).boundingBox(),
      ),
    );
    await user.evaluate(() => {
      const times: number[] = [];
      Object.assign(globalThis, { times });
      addEventListener("pointermove", ({ timeStamp }) => {
        requestAnimationFrame(() => times.push(performance.now() - timeStamp));
      });
    });
    for (let round = 0; round < 5; round += 1) {
      for (const box of boxes) {
        if (box) await user.mouse.move(box.x + 5, box.y + 5);
      }
    }
    const times = await user.evaluate(
      () => (globalThis as unknown as { times: number[] }).times,
    );
    const sorted = times.sort((left, right) => left - right);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(50);
  },
  newBrowserTestMs,
);

it(
  "says so when an element is gone before it could be read",
  async () => {
    const { actions, problems, user } = await watch();
    await session.setMode("record");
    await user.evaluate(() => {
      const { __probeviaSend } = globalThis as unknown as {
        __probeviaSend(message: object): void;
      };
      __probeviaSend({ type: "input", id: 999, text: "a", password: false });
      __probeviaSend({ type: "click", ids: [999], x: 1, y: 1 });
    });
    await eventually(() => expect(problems).toContain("lostElement"));
    expect(actions).toEqual([]);
  },
  newBrowserTestMs,
);

it(
  "tells when the user closes the browser",
  async () => {
    const { closed, user } = await watch();
    await user.close();
    await eventually(() => expect(closed).toHaveBeenCalledOnce());
    await session.setMode("record");
  },
  newBrowserTestMs,
);
