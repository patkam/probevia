import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  refusalFor,
  type StepContext,
} from "@probevia/core";
import type { Step } from "@probevia/schema";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { testedBrowser } from "./tested-browser.js";

const visits: string[] = [];
let shop: Server;
let other: Server;
let shopUrl: string;
let otherUrl: string;
let session: DriverSession;

async function listen(server: Server): Promise<string> {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const shopPage = () => `<!doctype html><meta charset="utf-8"><h1>shop</h1>
<a href="${otherUrl}/direct">direct</a>
<a href="/leave">redirect</a>
<a href="/leave" target="_blank">popup leaves</a>
<a href="/back" target="_blank">popup stays</a>
<iframe src="${otherUrl}/frame"></iframe>
<p id="cdn">waiting</p><script src="${otherUrl}/cdn.js"></script>`;

beforeAll(async () => {
  other = createServer((request, response) => {
    visits.push(request.url ?? "");
    const script = request.url === "/cdn.js";
    response
      .writeHead(200, {
        "content-type": script ? "text/javascript" : "text/html",
      })
      .end(
        script
          ? 'document.querySelector("#cdn").textContent = "loaded"'
          : "<h1>other</h1>",
      );
  });
  otherUrl = await listen(other);
  shop = createServer((request, response) => {
    const { url } = request;
    if (url === "/leave" || url === "/back") {
      const location = url === "/leave" ? `${otherUrl}/redirected` : "/";
      response.writeHead(302, { location }).end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html" }).end(shopPage());
  });
  shopUrl = await listen(shop);
});

afterAll(() => {
  for (const server of [shop, other]) {
    server?.closeAllConnections();
    server?.close();
  }
});

beforeEach(async () => {
  const allowlist = [new URL(shopUrl).host];
  session = await webDriver.open({
    testFile: "test",
    browser: testedBrowser,
    baseUrl: shopUrl,
    config: {
      root: ".",
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist,
      pools: {},
      settings: defaultSettings,
    },
    refuseNavigation: (url) => refusalFor(url, allowlist),
  });
}, 30_000);

afterEach(async () => {
  await session?.close();
  visits.length = 0;
}, 30_000);

const step = (action: Step, timeoutMs = 10_000) => {
  const context: StepContext = {
    signal: AbortSignal.timeout(timeoutMs),
    timeoutMs,
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
  };
  return session.execute(action, context);
};

const navigations = () =>
  visits.filter((path) => /direct|redirected/.test(path));

it("opens an allowed site with its frames and scripts from elsewhere", async () => {
  await step({ goto: "/back" });
  await step({ expect: { css: "#cdn", text: "loaded" } });
  await step({ expect: { url: `${shopUrl}/` } });
  expect(visits).toEqual(expect.arrayContaining(["/frame", "/cdn.js"]));
}, 30_000);

it("refuses a full address of another site before asking for it", async () => {
  await expect(step({ goto: `${otherUrl}/direct` })).rejects.toThrow(
    `ไม่อนุญาตให้เปิด ${new URL(otherUrl).host}`,
  );
  await expect(step({ goto: "file:///etc/hosts" })).rejects.toThrow(
    "เปิดได้เฉพาะ URL",
  );
  expect(navigations()).toEqual([]);
}, 30_000);

it("refuses a redirect to another site", async () => {
  await step({ goto: "/" });
  await expect(step({ goto: "/leave" })).rejects.toThrow("ไม่อนุญาตให้เปิด");
  if (testedBrowser === "chromium") expect(navigations()).toEqual([]);
  const page = await session.snapshot?.({ maxTokens: 1000, from: 0 });
  expect(page?.lines.join("\n")).not.toContain("other");
}, 30_000);

it.each(["direct", "redirect"])(
  "refuses a %s link to another site",
  async (text) => {
    await step({ goto: "/" });
    await expect(step({ click: { text, exact: true } })).rejects.toThrow(
      "ไม่อนุญาตให้เปิด",
    );
    if (testedBrowser === "chromium") expect(navigations()).toEqual([]);
    const page = await session.snapshot?.({ maxTokens: 1000, from: 0 });
    expect(page?.url.startsWith(otherUrl)).toBe(false);
  },
  30_000,
);

it("checks every hop of a new window", async () => {
  await step({ goto: "/" });
  await step({ click: { text: "popup stays" } });
  const leave = async () => {
    await step({ click: { text: "popup leaves" } });
    await step({ wait: "1s" });
  };
  await expect(leave()).rejects.toThrow("ไม่อนุญาตให้เปิด");
  expect(navigations()).toEqual([]);
}, 30_000);
