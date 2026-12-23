import { once } from "node:events";
import { createConnection } from "node:net";
import { networkInterfaces } from "node:os";
import { expect, it } from "vitest";
import { startServer } from "../src/server.js";
import { connect, engine } from "./helpers.js";

it("answers only a client that has the token", async () => {
  const { server, client } = await engine();
  expect(await client.call("engine.info", {})).toEqual({ version: "1.2.3" });
  await expect(connect(server.port, "secret-tokeN")).rejects.toThrow();
  await expect(connect(server.port, "")).rejects.toThrow();
  const bare = new WebSocket(`ws://127.0.0.1:${server.port}`);
  await once(bare, "error");
  await expect(startServer("", () => ({}) as never)).rejects.toThrow("token");
});

it("cannot be reached from another computer", async () => {
  const { server } = await engine();
  const outside = Object.values(networkInterfaces())
    .flat()
    .find((address) => address?.family === "IPv4" && !address.internal);
  if (!outside) return;
  const socket = createConnection(server.port, outside.address);
  const [error] = await once(socket, "error");
  expect(error.code).toBe("ECONNREFUSED");
});

it("says what is wrong with a request", async () => {
  const { client } = await engine();
  const call = (method: string, params: unknown) =>
    client.call(method as "engine.info", params as Record<string, never>);
  await expect(call("engine.stop", {})).rejects.toMatchObject({
    reason: "invalidRequest",
  });
  await expect(call("project.summary", { path: 1 })).rejects.toMatchObject({
    reason: "invalidRequest",
  });
});

it("downloads a browser once, tells how far it is, and can be stopped", async () => {
  const progress = { file: 1, percent: 40, megabytes: 100 };
  let downloads = 0;
  const { client, next, events } = await engine({
    isBrowserInstalled: (browser) => browser === "chrome",
    downloadBrowser: async (_browser, { signal, onProgress }) => {
      downloads += 1;
      onProgress(progress);
      if (downloads > 1) throw new Error("offline");
      await new Promise((stop) => signal.addEventListener("abort", stop));
      return false;
    },
  });
  const list = async () =>
    Object.fromEntries(
      (await client.call("browser.list", {})).map(({ browser, ...state }) => [
        browser,
        state,
      ]),
    );
  const status = (browser: "chrome" | "firefox") =>
    client.call("browser.status", { browser });
  expect(await status("chrome")).toEqual({ installed: true });
  expect(await status("firefox")).toEqual({ installed: false });
  await client.call("browser.cancel", { browser: "firefox" });
  await client.call("browser.install", { browser: "firefox" });
  await client.call("browser.install", { browser: "firefox" });
  expect(await next("browserProgress")).toMatchObject({
    browser: "firefox",
    progress,
  });
  expect(await list()).toEqual({
    chrome: { installed: true },
    msedge: { installed: false },
    chromium: { installed: false },
    firefox: { installed: false, downloading: progress },
    webkit: { installed: false },
  });
  await client.call("browser.cancel", { browser: "firefox" });
  expect(await next("browserInstalled")).toMatchObject({
    ok: false,
    cancelled: true,
  });
  expect(downloads).toBe(1);
  events.length = 0;
  await client.call("browser.install", { browser: "firefox" });
  expect(await next("browserInstalled")).toMatchObject({
    ok: false,
    cancelled: false,
  });
});
