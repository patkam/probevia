import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type DriverSession, defaultSettings } from "@probevia/core";
import type { Step } from "@probevia/schema";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { testedBrowser } from "./tested-browser.js";

const html = `<!doctype html><meta charset="utf-8">
<a href="/fast.csv">เร็ว</a>
<a href="/late.csv" onclick="event.preventDefault(); setTimeout(() => location.assign('/late.csv'), 300)">ช้า</a>
<a href="/tab" target="_blank">แท็บใหม่</a>
<a href="/endless.csv">ไม่จบ</a>`;

let server: Server;
let root: string;
let session: DriverSession;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "probevia-download-"));
  server = createServer(({ url = "/" }, response) => {
    if (url === "/" || url === "/tab") {
      const extra =
        url === "/tab" ? "<script>location.assign('/tab.csv')</script>" : "";
      response.writeHead(200, { "content-type": "text/html" });
      response.end(html + extra);
      return;
    }
    response.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${url.slice(1)}"`,
    });
    if (url === "/endless.csv") response.write("x".repeat(100_000));
    else response.end(`content of ${url}`);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  session = await webDriver.open({
    testFile: "a.probe.yaml",
    browser: testedBrowser,
    baseUrl: `http://127.0.0.1:${port}`,
    config: {
      root,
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
  await rm(root, { recursive: true, force: true });
});

const run = (step: Step, timeoutMs = 5000) =>
  session.execute(step, {
    timeoutMs,
    signal: AbortSignal.timeout(timeoutMs),
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: (name, save) => save(join(root, name)),
  });

const saved = (name: string) => readFile(join(root, name), "utf8");

beforeEach(() => run({ goto: "/" }));

it("saves files in the order they were downloaded, however fast", async () => {
  await run({ click: { text: "เร็ว" } });
  await run({ click: { text: "ช้า" } });
  await run({ download: "one.csv" });
  await run({ download: "two.csv" });
  expect(await saved("one.csv")).toBe("content of /fast.csv");
  expect(await saved("two.csv")).toBe("content of /late.csv");
});

it("saves a file from a new tab", async () => {
  await run({ click: { text: "แท็บใหม่" } });
  await run({ download: "tab.csv" });
  expect(await saved("tab.csv")).toBe("content of /tab.csv");
});

it("explains a download that never starts, never ends or cannot be saved", async () => {
  await expect(run({ download: "a.csv" }, 200)).rejects.toThrow(
    "ไม่มีไฟล์ที่ดาวน์โหลดจาก step ก่อนหน้า (รอ 200 ms)",
  );
  await run({ click: { text: "ไม่จบ" } });
  await expect(run({ download: "a.csv" }, 1000)).rejects.toThrow(
    'ดาวน์โหลด "endless.csv" ไม่เสร็จใน 1000 ms',
  );
  await run({ click: { text: "เร็ว" } });
  await expect(run({ download: "one.csv/a.csv" })).rejects.toThrow(
    'ดาวน์โหลด "fast.csv" ไม่สำเร็จ',
  );
});
