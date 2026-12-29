import { randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Har, HarEntry } from "@probevia/schema";
import {
  type Browser,
  chromium,
  firefox,
  type Page,
  webkit,
} from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { toHtml } from "../src/index.js";
import { failedTest, results, step, test } from "./sample.js";

const browsers = { chromium, firefox, webkit };
const testedBrowser = (process.env.PROBEVIA_TEST_BROWSER ??
  "chromium") as keyof typeof browsers;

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
  browser = await browsers[testedBrowser].launch();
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

it("shows Kanit for Thai and Latin text without a network", async () => {
  await openNetwork();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter(
        ({ family, status }) => /Kanit/.test(family) && status === "loaded",
      )
      .map(({ unicodeRange }) => unicodeRange.toUpperCase());
  });
  expect(loaded.some((range) => range.includes("U+E01-E5B"))).toBe(true);
  expect(loaded.some((range) => range.includes("U+0-FF"))).toBe(true);
});

it("scrolls through 2,000 requests in a moved folder", async () => {
  await openNetwork();
  const list = page.getByRole("list", { name: "รายการ request" });
  const scrolled = await list.evaluate(async (element) => {
    const scroller = element.parentElement as HTMLElement;
    const frames: number[] = [];
    let mostRows = 0;
    let last = performance.now();
    for (let frame = 0; frame < 60; frame += 1) {
      scroller.scrollTop += 900;
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      frames.push(now - last);
      last = now;
      mostRows = Math.max(mostRows, element.children.length);
    }
    scroller.scrollTop = scroller.scrollHeight;
    frames.sort((a, b) => a - b);
    return {
      mostRows,
      typicalFrame: frames[Math.floor(frames.length / 2)] as number,
    };
  });
  expect(scrolled.mostRows).toBeGreaterThan(10);
  expect(scrolled.mostRows).toBeLessThan(60);
  expect(scrolled.typicalFrame).toBeLessThan(100);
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

describe("saving a picture and the video", () => {
  const bytes = randomBytes(300_000);
  const filmed = test({
    video: { path: "assets/50% off/video.mp4" },
    steps: [
      step("goto /", {
        screenshots: [
          { name: "a", path: "assets/50% off/01-ก.png", automatic: true },
        ],
      }),
    ],
  });
  const save = async (name: string) => {
    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name }).click();
    const download = await downloading;
    return {
      name: download.suggestedFilename(),
      same: bytes.equals(await readFile(await download.path())),
    };
  };
  const saved = [
    { name: "search-run-step-1.png", same: true },
    { name: "search-run.mp4", same: true },
  ];

  beforeAll(async () => {
    const template = new URL("../dist/report.html", import.meta.url);
    const media = join(dir, "assets/50% off");
    await mkdir(media);
    for (const name of ["01-ก.png", "video.mp4"]) {
      await writeFile(join(media, name), bytes);
      await writeFile(
        join(media, `${name}.js`),
        `globalThis.__probeviaMedia("${bytes.toString("base64")}");\n`,
      );
    }
    await writeFile(
      join(dir, "filmed.html"),
      toHtml(await readFile(template, "utf8"), results([filmed])),
    );
  });

  const saveBoth = async () => [
    await save("ดาวน์โหลดภาพนี้"),
    await save("ดาวน์โหลดวิดีโอ"),
  ];

  it("works in a file without a server", async () => {
    const opensFilesOffline = browser.browserType().name() !== "webkit";
    const context = await browser.newContext({ offline: opensFilesOffline });
    page = await context.newPage();
    await page.goto(pathToFileURL(join(dir, "filmed.html")).href);
    expect(await saveBoth()).toEqual(saved);
  }, 30_000);

  it("works on a web page of a report without the copies", async () => {
    const server = createServer((request, response) => {
      const path = decodeURIComponent(request.url ?? "");
      readFile(join(dir, path)).then(
        (content) =>
          path.endsWith(".js")
            ? response.writeHead(404).end()
            : response
                .writeHead(200, {
                  "content-type": path.endsWith(".html")
                    ? "text/html"
                    : "application/octet-stream",
                })
                .end(content),
        () => response.writeHead(404).end(),
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/filmed.html`);
    expect(await saveBoth()).toEqual(saved);
    await page.close();
    server.closeAllConnections();
    server.close();
  }, 30_000);
});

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
