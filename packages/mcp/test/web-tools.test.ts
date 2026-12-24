import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { simpleLocatorSchema, testFileJsonSchema } from "@probevia/schema";
import { Ajv } from "ajv";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { parse } from "yaml";
import {
  browser,
  type Connection,
  connect,
  readLog,
  removeFolder,
  type Shop,
  shopProject,
  startShop,
} from "./helpers.js";

let shop: Shop;
let dir: string;
let ai: Connection;

beforeAll(async () => {
  shop = await startShop();
});

afterAll(() => shop?.close());

beforeEach(async () => {
  dir = await shopProject(shop.url);
  await writeFile(join(dir, ".env"), "QA_PASSWORD=demo-shop\n");
  ai = await connect({ project: dir });
});

afterEach(async () => {
  await ai?.close();
  await removeFolder(dir);
}, 30_000);

const done = async (name: string, input?: object) => {
  const { ok, text } = await ai.call(name, input);
  expect(ok, text).toBe(true);
  return text;
};

const locatorOf = (snapshot: string, start: string) => {
  const line = snapshot.split("\n").find((item) => item.startsWith(start));
  return simpleLocatorSchema.parse(JSON.parse(line?.split(" → ")[1] ?? ""));
};

it("searches the shop, takes a picture and saves a test that passes", async () => {
  expect(await done("web_open", { url: "/" })).toContain(shop.url);
  const home = await done("web_snapshot");
  await done("web_type", {
    locator: locatorOf(home, "- searchbox"),
    text: "${keyword}",
  });
  await done("web_click", { locator: locatorOf(home, '- button "ค้นหา"') });
  const picture = await done("web_screenshot", { name: "ผล" });
  const [, file = ""] = /บันทึกภาพแล้ว (.+) \(\d+ byte\)/.exec(picture) ?? [];
  expect((await stat(file)).size).toBeGreaterThan(1000);
  await done("web_close");
  const saved = await done("save_test", { name: "ค้นหา", tags: ["ai"] });
  expect(saved).toContain("tests/ค้นหา.probe.yaml");
  const yaml = await readFile(join(dir, "tests/ค้นหา.probe.yaml"), "utf8");
  expect(yaml).toMatch(/^name: ค้นหา\ncreatedBy: mcp\nneedsReview: true\n/);
  expect(yaml).toContain("text: ${keyword}");
  expect(yaml).toContain("fallback:");
  const run = JSON.parse(await done("run_tests", { tags: ["ai"] }));
  expect(run).toMatchObject({ status: "passed", passed: 1, failed: 0 });
  const again = await done("save_test", { name: "ค้นหา" });
  expect(again).toContain("tests/ค้นหา-2.probe.yaml");
}, 110_000);

it("answers a dialog, changes tab and keeps a value for later", async () => {
  await done("web_open", { url: "/products/usb-c" });
  const read = await done("web_read", {
    locator: { testId: "price" },
    saveAs: "price",
    match: "[0-9]+",
  });
  expect(read).toContain("/products/usb-c");
  await done("web_click", { locator: { role: "button", name: "ใส่ตะกร้า" } });
  await done("web_type", {
    locator: { role: "searchbox" },
    text: "${price} ${unique.id}",
  });
  await done("web_open", { url: "/cart" });
  await done("web_dialog", { dialog: "accept" });
  await done("web_click", { locator: { role: "button", name: "ล้างตะกร้า" } });
  await done("web_open", { url: "/contact" });
  await done("web_click", {
    locator: { role: "link", name: "เงื่อนไขการใช้งาน" },
  });
  expect(await done("web_tab", { tab: 2 })).toContain("/terms");
  expect(await done("web_tab", { tab: "close" })).toContain("/contact");
  const saved = await done("save_test", { name: "ครบทุกแบบ", tags: ["ai"] });
  expect(saved).toContain("  - dialog: accept\n  - click:");
  expect(saved).toContain("text: ${price} ${unique.id}");
  const run = JSON.parse(await done("run_tests", { tags: ["ai"] }));
  expect(run).toMatchObject({ status: "passed", passed: 1, failed: 0 });
}, 110_000);

it("keeps secrets out of answers, files and the log", async () => {
  await done("web_open", { url: "/login" });
  const password = { label: "รหัสผ่าน" };
  await done("web_type", { locator: { label: "อีเมล" }, text: "qa@a.com" });
  await done("web_type", { locator: password, text: "typed-by-ai" });
  await done("web_type", { locator: password, text: "${env.QA_PASSWORD}" });
  expect(await done("web_snapshot")).not.toContain("demo-shop");
  expect(await done("web_press", { key: "Enter" })).toContain("/account");
  const saved = await done("save_test", { name: "login" });
  expect(saved).toContain("ให้คนตั้ง QA_PASSWORD");
  expect(saved).toContain("press: Enter");
  const failed = await ai.call("web_type", {
    locator: { css: "#password-missing" },
    text: "never-typed",
  });
  expect(failed.ok).toBe(false);
  const { text, lines } = await readLog(dir);
  expect(lines).toHaveLength(8);
  for (const secret of ["demo-shop", "typed-by-ai", "never-typed"]) {
    expect(text).not.toContain(secret);
    expect(saved).not.toContain(secret);
  }
}, 60_000);

it("opens only allowed sites and follows changes in the config", async () => {
  const refused = await ai.call("web_open", { url: "https://example.com/" });
  expect(refused).toMatchObject({ ok: false });
  expect(refused.text).toContain('เพิ่ม "example.com" ใน mcp.allowlist');
  await done("web_open", { url: `${shop.url}/search?q=หูฟัง` });
  const config = join(dir, "probevia.config.yaml");
  const text = await readFile(config, "utf8");
  await writeFile(config, `${text}mcp: { allowlist: [other.example.com] }\n`);
  const { ok, text: message } = await ai.call("web_open", { url: "/" });
  expect(ok).toBe(false);
  expect(message).toContain("other.example.com");
}, 60_000);

it("asks for a full address when it cannot tell the site", async () => {
  await writeFile(
    join(dir, "probevia.config.yaml"),
    `version: 1
name: สองเว็บ
targets:
  a: { baseUrl: ${shop.url} }
  b: { baseUrl: ${shop.url.replace("127.0.0.1", "localhost")} }
settings: { browser: ${browser} }
`,
  );
  expect((await ai.call("web_open", { url: "/" })).text).toContain("URL เต็ม");
  await done("web_open", { url: `${shop.url}/login` });
  const elsewhere = `${shop.url.replace("127.0.0.1", "localhost")}/login`;
  await ai.call("web_open", { url: elsewhere });
  const saved = await done("save_test", { name: "สองเว็บ" });
  expect(saved).toContain("target: a\nsteps:\n  - goto: /login\n");
}, 60_000);

it("explains calls that come too early", async () => {
  for (const name of ["web_snapshot", "web_close"]) {
    expect((await ai.call(name)).text).toContain("web_open ก่อน");
  }
  expect((await ai.call("save_test", { name: "x" })).text).toContain(
    "ยังไม่มี step",
  );
  expect(await readdir(dir)).not.toContain("tests");
});

it("saves files that follow the JSON Schema", async () => {
  await done("web_open", { url: "/" });
  const saved = await done("save_test", { name: "หน้าแรก", tags: [] });
  expect(saved).not.toContain("tags");
  const yaml = await readFile(join(dir, "tests/หน้าแรก.probe.yaml"), "utf8");
  const validate = new Ajv({ allowUnionTypes: true }).compile(
    testFileJsonSchema(),
  );
  expect(validate(parse(yaml)), JSON.stringify(validate.errors)).toBe(true);
}, 60_000);

it("reads a long page in parts and starts over after a failed open", async () => {
  const site = createServer((_request, response) => {
    response.setHeader("content-type", "text/html; charset=utf-8");
    const links = Array.from(
      { length: 900 },
      (_, i) => `<a href="/${i}">สินค้า ${i}</a>`,
    );
    response.end(`<title>ยาว</title>${links.join("")}`);
  });
  await new Promise<void>((ready) => site.listen(0, "127.0.0.1", ready));
  const { port } = site.address() as AddressInfo;
  await writeFile(
    join(dir, "probevia.config.yaml"),
    `version: 1
name: ยาว
targets: { web: { baseUrl: "http://127.0.0.1:${port}" } }
mcp: { allowlist: [127.0.0.1] }
settings: { browser: ${browser} }
`,
  );
  await done("web_open", { url: "/" });
  const first = await done("web_snapshot");
  const [, from] = /web_snapshot ด้วย from (\d+)$/.exec(first) ?? [];
  const next = await done("web_snapshot", { from: Number(from) });
  expect(next).toContain("สินค้า");
  expect(next.split("\n")[1]).not.toBe(first.split("\n")[1]);
  await done("web_close");
  site.closeAllConnections();
  await new Promise((closed) => site.close(closed));
  expect((await ai.call("web_open", { url: "/" })).ok).toBe(false);
  expect((await ai.call("web_snapshot")).text).toContain("web_open ก่อน");
}, 60_000);
