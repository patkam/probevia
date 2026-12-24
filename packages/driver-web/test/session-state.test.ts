import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type DriverSession,
  defaultSettings,
  type SessionOptions,
} from "@probevia/core";
import type { Step } from "@probevia/schema";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { webDriver } from "../src/index.js";
import { newBrowserStepMs, testedBrowser } from "./tested-browser.js";

const html = `<!doctype html><meta charset="utf-8"><p id="seen"></p><script>
const show = (indexed) => {
  document.querySelector("#seen").textContent =
    [document.cookie, localStorage.getItem("a"), sessionStorage.getItem("a"), indexed].join("|");
};
const opening = indexedDB.open("app", 1);
opening.onupgradeneeded = () => opening.result.createObjectStore("auth");
opening.onsuccess = () => {
  const store = opening.result.transaction("auth", "readwrite").objectStore("auth");
  if (location.pathname === "/login") {
    document.cookie = "a=cookie";
    localStorage.setItem("a", "local");
    sessionStorage.setItem("a", "tab");
    store.put("indexed", "a");
  }
  const reading = store.get("a");
  reading.onsuccess = () => show(reading.result);
};
</script>`;
const everything = "a=cookie|local|tab|indexed";

let server: Server;
let baseUrl: string;
const opened: DriverSession[] = [];

beforeAll(async () => {
  server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" }).end(html);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await Promise.all(opened.splice(0).map((session) => session.close()));
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

async function open(extra: Partial<SessionOptions> = {}) {
  const session = await webDriver.open({
    testFile: "a.probe.yaml",
    browser: testedBrowser,
    baseUrl,
    config: {
      root: ".",
      targets: {},
      variables: {},
      mcpEnabled: true,
      allowlist: [],
      pools: {},
      settings: { ...defaultSettings, timeout: `${newBrowserStepMs}ms` },
    },
    ...extra,
  });
  opened.push(session);
  return session;
}

async function execute(session: DriverSession, ...steps: Step[]) {
  for (const step of steps) {
    await session.execute(step, {
      timeoutMs: newBrowserStepMs,
      signal: AbortSignal.timeout(newBrowserStepMs),
      usedFallback: () => {},
      attachScreenshot: async () => {},
      saveValue: () => {},
      saveDownload: async () => {},
    });
  }
}

const seen: Step = { expect: { css: "#seen", text: everything } };

it("carries every kind of storage to a new browser, on the same page", async () => {
  const first = await open();
  await execute(first, { goto: "/login" }, seen, { goto: "/account" }, seen);
  const state = await first.saveState?.();
  const second = await open({ state });
  await execute(second, { expect: { url: { contains: "/account" } } }, seen, {
    goto: "/next",
  });
  await execute(second, seen);
  const fresh = await open();
  await execute(
    fresh,
    { goto: "/account" },
    { expect: { css: "#seen", text: "|||" } },
  );
}, 30_000);

it("stays on an empty page when nothing was opened yet", async () => {
  const first = await open();
  const cookie = { type: "cookie", key: "a", value: "early" } as const;
  await execute(first, { storage: { ...cookie, set: true } });
  const second = await open({ state: await first.saveState?.() });
  await execute(
    second,
    { goto: "/account" },
    { expect: { css: "#seen", text: { contains: "a=early" } } },
  );
}, 30_000);

it("fails to open when the saved page is gone", async () => {
  const first = await open();
  await execute(first, { goto: "/account" });
  const state = (await first.saveState?.()) as { url: string };
  const gone = { ...state, url: "http://127.0.0.1:1/" };
  await expect(open({ state: gone })).rejects.toThrow("127.0.0.1:1");
}, 30_000);
