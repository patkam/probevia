import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { webDriver } from "@probevia/driver-web";
import { resultsSchema } from "@probevia/schema";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { execute } from "../src/index.js";

const example = resolve(import.meta.dirname, "../../../examples/demo-shop");

let shop: { url: string; close(): Promise<void> };
let cwd: string;
let output: string[] = [];

beforeAll(async () => {
  const server = pathToFileURL(join(example, "server.mjs")).href;
  shop = await (await import(server)).startShop();
  cwd = await mkdtemp(join(tmpdir(), "probevia-demo-"));
  for (const path of ["tests", "failing", "flows", "data", "scripts"]) {
    await cp(join(example, path), join(cwd, path), { recursive: true });
  }
  const config = await readFile(join(example, "probevia.config.yaml"), "utf8");
  await writeFile(
    join(cwd, "probevia.config.yaml"),
    config.replace("http://127.0.0.1:4173", shop.url),
  );
});

afterAll(async () => {
  await shop?.close();
  await rm(cwd, { recursive: true, force: true });
});

beforeEach(() => {
  output = [];
});

const browser = process.env.PROBEVIA_TEST_BROWSER ?? "chromium";

const runDemo = (...args: string[]) =>
  execute(["run", "--browser", browser, ...args], {
    cwd,
    processEnv: {},
    interactive: false,
    write: (text) => output.push(text),
    out: (text) => output.push(text),
    err: (text) => output.push(text),
    ask: async () => undefined,
    driver: webDriver,
  });

const reportPath = () => output.at(-1)?.replace("report: ", "") ?? "";

async function assetsOf(test: string) {
  const files = await readdir(
    join(cwd, dirname(reportPath()), `assets/01-${test}-${browser}`),
  );
  return files.sort();
}

it("skips the welcome message by setting localStorage first", async () => {
  expect(await runDemo("tests/welcome.probe.yaml"), output.join("\n")).toBe(0);
  expect(output.join("\n")).toContain(
    '✓ storage set localStorage "welcome_seen" = "yes"',
  );
}, 30_000);

it("runs the search example in a real browser", async () => {
  expect(await runDemo("tests/search.probe.yaml"), output.join("\n")).toBe(0);
  expect(output.filter((line) => line.startsWith("  ✓ "))).toHaveLength(7);
  expect(await assetsOf("search")).toEqual([
    "07-หลังค้นหา.png",
    "07-หลังค้นหา.png.js",
    "network.har",
    "network.js",
  ]);
}, 30_000);

it("gives a test in TypeScript the same results as in YAML", async () => {
  expect(await runDemo("--grep", "ค้นหาสินค้า"), output.join("\n")).toBe(0);
  const file = join(cwd, dirname(reportPath()), "results.json");
  const { tests } = resultsSchema.parse(
    JSON.parse(await readFile(file, "utf8")),
  );
  const [typescript, yaml] = tests.map(({ steps }) =>
    steps.map(({ description, status, screenshots }) => ({
      description,
      status,
      screenshots: screenshots.map(({ name }) => name),
    })),
  );
  expect(tests.map((test) => test.file)).toEqual([
    "tests/search-typescript.probe.ts",
    "tests/search.probe.yaml",
  ]);
  expect(typescript).toEqual(yaml);
  expect(typescript).toHaveLength(7);
}, 30_000);

it("runs code between the steps of a TypeScript test", async () => {
  expect(await runDemo("tests/prices.probe.ts"), output.join("\n")).toBe(0);
  expect(output.join("\n")).toContain("ผ่าน 2 พัง 0 จาก 2 test");
}, 30_000);

it("downloads a file, checks it and keeps it with the report", async () => {
  expect(await runDemo("tests/download.probe.yaml"), output.join("\n")).toBe(0);
  const folder = join(cwd, dirname(reportPath()));
  const { tests } = resultsSchema.parse(
    JSON.parse(await readFile(join(folder, "results.json"), "utf8")),
  );
  const [file] = tests[0]?.steps[2]?.downloads ?? [];
  expect(file?.path).toBe(
    `assets/downloads/01-download-${browser}/03-สินค้า.csv`,
  );
  const text = await readFile(join(folder, file?.path ?? ""), "utf8");
  expect(text).toContain("ลำโพงพกพา,890");
  expect(Buffer.byteLength(text)).toBe(file?.size);
}, 30_000);

it("uses the output of a command in later steps", async () => {
  expect(await runDemo("tests/command.probe.yaml"), output.join("\n")).toBe(0);
  expect(output.join("\n")).toContain(
    '✓ type "สายชาร์จ" → placeholder "ค้นหาสินค้า"',
  );
}, 30_000);

it("points at the broken step and skips the rest", async () => {
  expect(await runDemo("failing/search.probe.yaml", "--timeout", "2s")).toBe(1);
  const text = output.join("\n");
  expect(text).toContain(
    'คาดว่ามีคำว่า "สายชาร์จ" แต่เจอ "หูฟังไร้สาย รุ่น A1" (รอ 2000 ms)\n      failing/search.probe.yaml:15:5',
  );
  expect(output.filter((line) => line.endsWith("(ข้าม)"))).toHaveLength(2);
  expect(await assetsOf("search")).toEqual([
    "05-failed.png",
    "05-failed.png.js",
    "network.har",
    "network.js",
    "video.mp4",
    "video.mp4.js",
  ]);
}, 30_000);

it("changes three tests by editing the flow they share", async () => {
  const flowFile = join(cwd, "flows/login.flow.yaml");
  const original = await readFile(flowFile, "utf8");
  expect(await runDemo("--tag", "member"), output.join("\n")).toBe(0);
  expect(output.join("\n")).toContain("ผ่าน 3 พัง 0 จาก 3 test");
  await writeFile(flowFile, original.replace("บัญชีของฉัน", "หน้าสมาชิก"));
  output = [];
  try {
    expect(await runDemo("--tag", "member", "--timeout", "1s")).toBe(1);
  } finally {
    await writeFile(flowFile, original);
  }
  const text = output.join("\n");
  expect(text).toContain("ผ่าน 0 พัง 3 จาก 3 test");
  for (const [name, line] of [
    ["account", 7],
    ["logout", 5],
    ["member-search", 5],
  ]) {
    expect(text).toContain(
      `flows/login.flow.yaml:11:5\n      เรียกจาก tests/${name}.probe.yaml:${line}:5 (use login)`,
    );
  }
}, 60_000);

async function readResults() {
  const file = join(cwd, dirname(reportPath()), "results.json");
  return resultsSchema.parse(JSON.parse(await readFile(file, "utf8")));
}

it("shows that the cart id was stored at step 2", async () => {
  expect(await runDemo("tests/cart.probe.yaml", "--video", "always")).toBe(0);
  const { capture, tests } = await readResults();
  expect(capture.video).toBe("always");
  const [test] = tests;
  expect(test?.steps.map(({ storage }) => storage?.changes.length)).toEqual([
    0, 1, 0, 0,
  ]);
  expect(test?.steps[1]?.storage?.changes[0]).toMatchObject({
    type: "localStorage",
    key: "cart_id",
    change: "added",
  });
  expect(await assetsOf("cart")).toEqual([
    "network.har",
    "network.js",
    "video.mp4",
    "video.mp4.js",
  ]);
}, 30_000);

it("never writes a password from .env to the HAR or the report", async () => {
  const flowFile = join(cwd, "flows/login.flow.yaml");
  const original = await readFile(flowFile, "utf8");
  await writeFile(join(cwd, ".env"), "SHOP_LOGIN=demo-shop\n");
  await writeFile(
    flowFile,
    original.replace(
      /password: .*demo-shop.*/,
      'password: "${env.SHOP_LOGIN}"',
    ),
  );
  expect(await runDemo("tests/account.probe.yaml"), output.join("\n")).toBe(0);
  const folder = join(cwd, dirname(reportPath()));
  const files = await readdir(folder, { recursive: true });
  const texts = files.filter((name) => /\.(har|js|json|html|xml)$/.test(name));
  expect(texts).toHaveLength(5);
  for (const name of texts) {
    const text = await readFile(join(folder, name), "utf8");
    expect(text.includes("demo-shop"), name).toBe(false);
  }
  await rm(join(cwd, ".env"));
  await writeFile(flowFile, original);
}, 30_000);

it("runs the product, price and cart examples, and one test per CSV row", async () => {
  const added = ["product", "price-filter", "cart-remove", "search-csv"];
  const pattern = `tests/{${added.join(",")},product-english}.probe.{yaml,ts}`;
  expect(await runDemo(pattern), output.join("\n")).toBe(0);
  expect(output.join("\n")).toContain("ผ่าน 8 พัง 0 จาก 8 test");
}, 60_000);

it("answers a dialog, works in a new tab and compares a price it read", async () => {
  expect(
    await runDemo("tests/{cart-clear,terms,same-price}.probe.yaml"),
    output.join("\n"),
  ).toBe(0);
  expect(output.join("\n")).toContain("ผ่าน 3 พัง 0 จาก 3 test");
  const { tests } = await readResults();
  const saved = tests.flatMap(({ steps }) => steps.map((step) => step.saved));
  expect(saved.filter(Boolean)).toEqual([{ name: "price", value: "199" }]);
}, 60_000);

it("runs a test once per row of a table, and names the row that failed", async () => {
  const table = join(cwd, "data/keywords.csv");
  const text = await readFile(table, "utf8");
  await writeFile(table, text.replace("USB-C", "ผิด"));
  try {
    expect(
      await runDemo("tests/search-data.probe.yaml", "--timeout", "1s"),
    ).toBe(1);
  } finally {
    await writeFile(table, text);
  }
  const shown = output.join("\n");
  expect(shown).toContain("✓ หาสินค้าตามคำในตาราง · แถวที่ 1: หูฟัง");
  expect(shown).toContain("✗ หาสินค้าตามคำในตาราง · แถวที่ 2: สายชาร์จ");
  expect(shown).toContain("ตรวจข้อมูลทดสอบแถวที่ 2 ที่ data/keywords.csv:3:1");
  expect(shown).toContain("ผ่าน 3 พัง 1 จาก 4 รอบ");
}, 60_000);

it("keeps the tests that fail on purpose under one tag", async () => {
  expect(await runDemo("--tag", "demo-fail")).toBe(2);
  output = [];
  await runDemo("failing", "--tag", "demo-fail", "--timeout", "1s");
  expect(output.join("\n")).toContain("ผ่าน 0 พัง 2 จาก 2 test");
}, 60_000);
