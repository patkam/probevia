import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  type StepContext,
} from "@probevia/core";
import {
  type SimpleLocator,
  type Step,
  simpleLocatorSchema,
} from "@probevia/schema";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { estimateTokens } from "../src/page-snapshot.js";
import { testedBrowser } from "./tested-browser.js";

const cards = ["หมวก", "ร่ม"]
  .map(
    (name) => `<li>${name} <button onclick="said('${name}')">ซื้อ</button></li>`,
  )
  .join("");

const form = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ฟอร์ม</title>
<main><h1>สมัครสมาชิก</h1><p>กรอก  ให้ครบ</p>
<form onsubmit="return false">
<label>อีเมล <input name="email" value="qa@example.com"></label>
<label>รหัส <input type="password" value="hunter22"></label>
<label><input type="checkbox" checked> รับข่าว</label>
<select aria-label="จังหวัด"><option>เชียงใหม่<option selected>น่าน</select>
<button disabled>ส่ง</button></form>
<ul>${cards}</ul>
<div style="cursor:pointer" data-testid="tile" onclick="said('tile')">เปิดแผนที่</div>
<div style="cursor:pointer" id="photo" onclick="said('photo')"><svg width="20" height="20"></svg></div>
<table><tr><td>สี <b>แดง</b></td><td>10 <em>ชิ้น</em></td></tr></table>
<iframe srcdoc="<button>ข้างใน</button>"></iframe>
<output role="status"></output>
<script>const said = (text) => { document.querySelector("output").textContent = "ได้ " + text; };</script></main>`;

const long = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ยาว</title>
${Array.from({ length: 400 }, (_, index) => `<p>แถวที่ ${index} มีข้อความภาษาไทยยาวพอสมควร</p>`).join("")}
<button>สุดท้าย</button>`;

let server: Server;
let session: DriverSession;

const perform = async (step: Step, context: Partial<StepContext> = {}) =>
  session.execute(step, {
    signal: AbortSignal.timeout(5000),
    timeoutMs: 5000,
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
    ...context,
  });

const snapshot = async (from = 0, maxTokens = 7500) => {
  const page = await session.snapshot?.({ from, maxTokens });
  if (!page) throw new Error("no snapshot");
  return page;
};

const locatorIn = (line: string | undefined): SimpleLocator =>
  simpleLocatorSchema.parse(JSON.parse(line?.split(" → ")[1] ?? ""));

beforeAll(async () => {
  server = createServer((request, response) => {
    response
      .writeHead(200, { "content-type": "text/html" })
      .end(request.url === "/long" ? long : form);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  session = await webDriver.open({
    testFile: "test",
    browser: testedBrowser,
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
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
}, 30_000);

afterAll(async () => {
  await session?.close();
  server?.closeAllConnections();
  server?.close();
});

beforeEach(async () => {
  await perform({ goto: "/" });
});

it("shows text, fields and their state in a few lines", async () => {
  const { title, lines } = await snapshot();
  const text = lines.join("\n");
  expect(title).toBe("ฟอร์ม");
  expect(lines.slice(0, 2)).toEqual(['- heading "สมัครสมาชิก"', "- กรอก ให้ครบ"]);
  expect(text).toContain('textbox "อีเมล" value "qa@example.com" → {"role"');
  expect(text).toContain('textbox "รหัส" value "••••"');
  expect(text).not.toContain("hunter22");
  expect(text).toMatch(/checkbox "รับข่าว" \[checked\]/);
  expect(text).toContain('options "เชียงใหม่", "น่าน" (เลือกอยู่)');
  expect(text).toMatch(/button "ส่ง" \[disabled\]/);
  expect(text).toContain("- iframe (ใช้ element ข้างในไม่ได้)");
  expect(text).toMatch(/- .*สี แดง 10 ชิ้น/);
  expect(text).not.toContain('ข้างใน"');
}, 30_000);

it("suggests locators that a click can use at once", async () => {
  const { lines } = await snapshot();
  const buy = lines.filter((line) => line.includes('button "ซื้อ"'));
  const clickable = lines.filter((line) => line.startsWith("- clickable"));
  expect(buy).toHaveLength(2);
  expect(clickable).toHaveLength(2);
  for (const [line, said] of [
    [buy[0], "หมวก"],
    [buy[1], "ร่ม"],
    [clickable[0], "tile"],
    [clickable[1], "photo"],
  ]) {
    await perform({ click: locatorIn(line) });
    await perform({ expect: { role: "status", text: `ได้ ${said}` } });
  }
}, 30_000);

it("cuts a long page and continues where it stopped", async () => {
  await perform({ goto: "/long" });
  const first = await snapshot();
  expect(estimateTokens(first.lines.join("\n"))).toBeLessThanOrEqual(7500);
  expect(first.next).toBe(first.lines.length);
  const all = [...first.lines];
  for (let { next } = first; next !== undefined; ) {
    const page = await snapshot(next);
    all.push(...page.lines);
    next = page.next;
  }
  expect(all).toHaveLength(401);
  expect(all.at(-1)).toContain('button "สุดท้าย"');
}, 30_000);

it("finds other locators of the same element, most stable first", async () => {
  expect(await session.suggestLocators?.({ css: "[name=email]" }, 100)).toEqual(
    [
      { role: "textbox", name: "อีเมล" },
      { label: "อีเมล" },
      { css: 'input[name="email"]' },
    ],
  );
  await expect(session.suggestLocators?.({ text: "ไม่มี" }, 100)).rejects.toThrow(
    'ไม่พบ element text "ไม่มี"',
  );
}, 30_000);

it("tells which typed text went into a password field", async () => {
  const typed: string[] = [];
  const typedPassword = (text: string) => typed.push(text);
  await perform(
    { type: { into: { label: "อีเมล" }, text: "a@b.c" } },
    { typedPassword },
  );
  await perform(
    { type: { into: { label: "รหัส" }, text: "secret-1" } },
    { typedPassword },
  );
  expect(typed).toEqual(["secret-1"]);
}, 30_000);
