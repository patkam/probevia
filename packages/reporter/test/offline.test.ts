import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Har, HarEntry } from "@probevia/schema";
import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { toHtml } from "../src/index.js";
import { failedTest, results } from "./sample.js";

let browser: Browser;
let page: Page;
let root: string;
let dir: string;

const entryAt = (index: number): HarEntry => ({
  startedDateTime: "2026-12-23T07:10:23.456Z",
  time: 1,
  request: {
    method: "GET",
    url: `https://shop.example/item/${index}`,
    headers: [],
    cookies: [],
    queryString: [],
    bodySize: 0,
  },
  response: {
    status: 200,
    statusText: "OK",
    headers: [],
    cookies: [],
    content: {
      size: 20,
      mimeType: "text/plain",
      text: `สินค้า ${index}\n</script> "ก"`,
    },
    redirectURL: "",
    bodySize: 20,
  },
  _probeviaStep: 1,
});

const har: Har = {
  log: {
    version: "1.2",
    creator: { name: "Playwright", version: "1" },
    entries: Array.from({ length: 2000 }, (_, index) => entryAt(index)),
  },
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "probevia-offline-"));
  const written = join(root, "written");
  await mkdir(join(written, "assets"), { recursive: true });
  const json = JSON.stringify(har);
  await writeFile(
    join(written, "assets/network.js"),
    `globalThis.__probeviaNetwork(${json});\n`,
  );
  const network = {
    har: "assets/network.har",
    script: "assets/network.js",
    requests: 2000,
    failed: 0,
    bytes: 0,
  };
  const template = new URL("../dist/report.html", import.meta.url);
  await writeFile(
    join(written, "report.html"),
    toHtml(
      await readFile(template, "utf8"),
      results([{ ...failedTest, network }]),
    ),
  );
  dir = join(root, "moved here");
  await rename(written, dir);
  browser = await chromium.launch();
}, 30_000);

afterEach(() => page?.close());

afterAll(async () => {
  await browser?.close();
  await rm(root, { recursive: true, force: true });
});

async function openNetwork() {
  const context = await browser.newContext({ offline: true });
  page = await context.newPage();
  await page.goto(pathToFileURL(join(dir, "report.html")).href);
  await page.getByRole("button", { name: "Network" }).click();
  await page.getByRole("list", { name: "รายการ request" }).waitFor();
}

it("opens in the language it was written in", async () => {
  const template = new URL("../dist/report.html", import.meta.url);
  const file = join(dir, "english.html");
  const text = await readFile(template, "utf8");
  await writeFile(file, toHtml(text, results([failedTest]), "en"));
  page = await browser.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.getByRole("navigation", { name: "Tests" }).waitFor();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
});

it("scrolls through 2,000 requests in a moved folder", async () => {
  await openNetwork();
  const list = page.getByRole("list", { name: "รายการ request" });
  const slowest = await list.evaluate(async (element) => {
    const scroller = element.parentElement as HTMLElement;
    let last = performance.now();
    let longest = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      scroller.scrollTop += 900;
      await new Promise(requestAnimationFrame);
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }
    scroller.scrollTop = scroller.scrollHeight;
    return longest;
  });
  expect(slowest).toBeLessThan(500);
  await page.getByRole("button", { name: /item\/1999/ }).click();
  await page.getByRole("tab", { name: "Response" }).click();
  expect(await page.locator("pre").textContent()).toContain("สินค้า 1999");
}, 30_000);

it("saves the HAR without a server", async () => {
  await openNetwork();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save HAR" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^cart-run-2026-12-2\d\.har$/);
  const saved = await readFile(await download.path(), "utf8");
  expect(JSON.parse(saved)).toEqual(har);
}, 30_000);

it("copies the exact text, also when the clipboard is refused", async () => {
  await openNetwork();
  await page.evaluate(() => {
    Object.assign(globalThis, { copied: [] });
    document.addEventListener("copy", () => {
      const area = document.activeElement as HTMLTextAreaElement;
      (globalThis as never as { copied: string[] }).copied.push(area.value);
    });
    navigator.clipboard.writeText = async () => {
      throw new Error("refused");
    };
  });
  await page.getByRole("tab", { name: "Response" }).click();
  await page.getByRole("button", { name: "คัดลอก body" }).click();
  await page.getByRole("button", { name: "คัดลอกแล้ว" }).waitFor();
  expect(
    await page.evaluate(
      () => (globalThis as never as { copied: string[] }).copied,
    ),
  ).toEqual([entryAt(0).response.content.text]);
}, 30_000);
