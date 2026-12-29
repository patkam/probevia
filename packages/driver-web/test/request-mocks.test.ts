import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  type InterceptedReply,
  type InterceptedRequest,
  type StepContext,
} from "@probevia/core";
import type { Step } from "@probevia/schema";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { testedBrowser } from "./tested-browser.js";

const api = "https://api.example.com";
const seen: InterceptedRequest[] = [];
let answer: (request: InterceptedRequest) => Promise<InterceptedReply>;
let page = "";
let site: Server;
let siteUrl: string;
let session: DriverSession;

const reply = (
  status: number,
  body: string | Uint8Array,
  headers: [string, string][] = [],
): InterceptedReply => ({
  action: "reply",
  status,
  headers: [["access-control-allow-origin", "*"], ...headers],
  body: Buffer.from(body),
});

beforeAll(async () => {
  site = createServer((request, response) => {
    response.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      ...(request.url === "/real" ? { "x-real": "1" } : {}),
    });
    response.end(request.url === "/real" ? "from the site" : page);
  });
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  siteUrl = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});

afterAll(() => {
  site?.closeAllConnections();
  site?.close();
});

beforeEach(async () => {
  seen.length = 0;
  session = await webDriver.open({
    testFile: "test",
    browser: testedBrowser,
    baseUrl: siteUrl,
    config: {
      root: ".",
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist: [],
      pools: {},
      settings: defaultSettings,
    },
    intercept: {
      matches: (url) => url.startsWith(api) || url.endsWith("/real"),
      handle: (request) => {
        seen.push(request);
        return answer(request);
      },
    },
  });
}, 30_000);

afterEach(() => session?.close(), 30_000);

const step = (action: Step) => {
  const context: StepContext = {
    signal: AbortSignal.timeout(10_000),
    timeoutMs: 10_000,
    usedFallback: () => {},
    attachScreenshot: async () => {},
    saveValue: () => {},
    saveDownload: async () => {},
  };
  return session.execute(action, context);
};

async function open(script: string) {
  page = `<!doctype html><p id="out">waiting</p><script type="module">
const out = document.querySelector("#out");
try { ${script} } catch { out.textContent = "failed"; }
</script>`;
  await step({ goto: "/" });
}

const shows = (text: string) => step({ expect: { css: "#out", text } });

it("gives the page the answer, with what the page sent", async () => {
  answer = async ({ method }) =>
    method === "OPTIONS"
      ? reply(204, "", [["access-control-allow-headers", "*"]])
      : reply(201, '{"name":"สมชาย"}', [["content-type", "application/json"]]);
  await open(`
    const got = await fetch("${api}/login?a=1", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"user":"ก"}',
    });
    out.textContent = got.status + " " + (await got.json()).name;
  `);
  await shows("201 สมชาย");
  const sent = seen.find(({ method }) => method === "POST");
  expect(sent).toMatchObject({
    url: `${api}/login?a=1`,
    headers: { "content-type": "application/json" },
  });
  expect(Buffer.from(sent?.body ?? "").toString()).toBe('{"user":"ก"}');
}, 30_000);

it("keeps the bytes of a file and headers that come twice", async () => {
  answer = async () =>
    reply(200, new Uint8Array([0, 255, 128, 10]), [
      ["content-type", "application/octet-stream"],
      ["access-control-expose-headers", "x-tag"],
      ["x-tag", "a"],
      ["x-tag", "b"],
    ]);
  await open(`
    const got = await fetch("${api}/file");
    const bytes = new Uint8Array(await got.arrayBuffer());
    out.textContent = bytes.join(" ") + " " + got.headers.get("x-tag");
  `);
  await shows("0 255 128 10 a, b");
}, 30_000);

it("lets a request go on to the site", async () => {
  answer = async () => ({ action: "continue" });
  await open(`
    const got = await fetch("/real");
    out.textContent = await got.text();
  `);
  await shows("from the site");
}, 30_000);

it.each([
  ["cuts the connection", async () => ({ action: "abort" }) as const],
  ["fails when the answer cannot be made", () => Promise.reject(new Error())],
])(
  "%s",
  async (_name, handle) => {
    answer = handle;
    await open(`await fetch("${api}/gone"); out.textContent = "answered";`);
    await shows("failed");
  },
  30_000,
);

it("sets every cookie of an answer", async () => {
  answer = async () => ({
    action: "reply",
    status: 200,
    headers: [
      ["set-cookie", "one=1; Path=/"],
      ["set-cookie", "two=2; Path=/"],
    ],
    body: Buffer.from("ok"),
  });
  await open(`
    await fetch("/real");
    out.textContent = document.cookie.split("; ").sort().join(" ");
  `);
  await shows("one=1 two=2");
}, 30_000);
