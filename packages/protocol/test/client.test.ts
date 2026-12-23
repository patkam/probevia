import { expect, it, vi } from "vitest";
import {
  EngineClient,
  type EngineEvent,
  type EngineSocket,
  isMethod,
  methodParams,
  subprotocolsOf,
  tokenIn,
} from "../src/index.js";

class FakeSocket extends EventTarget {
  readyState = 1;
  readonly sent: string[] = [];
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
  receive(message: unknown) {
    const data = JSON.stringify(message);
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

async function connected() {
  const socket = new FakeSocket();
  const connecting = EngineClient.connect(socket as unknown as EngineSocket);
  socket.dispatchEvent(new Event("open"));
  return { socket, client: await connecting };
}

it("matches answers to calls, in any order", async () => {
  const { socket, client } = await connected();
  const first = client.call("engine.info", {});
  const second = client.call("browser.status", { browser: "firefox" });
  expect(JSON.parse(socket.sent[1] ?? "")).toEqual({
    jsonrpc: "2.0",
    id: 2,
    method: "browser.status",
    params: { browser: "firefox" },
  });
  socket.receive({ jsonrpc: "2.0", id: 2, result: { installed: true } });
  socket.receive({ jsonrpc: "2.0", id: 1, result: { version: "1" } });
  socket.receive({ jsonrpc: "2.0", id: 9, result: null });
  socket.receive({ jsonrpc: "2.0", id: null, result: null });
  expect(await second).toEqual({ installed: true });
  expect(await first).toEqual({ version: "1" });
});

it("turns a failure into an error with its problems", async () => {
  const { socket, client } = await connected();
  const call = client.call("engine.info", {});
  const problems = [{ message: { text: "พัง" }, file: "a" }];
  socket.receive({
    jsonrpc: "2.0",
    id: 1,
    error: {
      code: -32000,
      message: "x",
      data: { reason: "problems", problems },
    },
  });
  await expect(call).rejects.toMatchObject({ reason: "problems", problems });
});

it("passes events on until told to stop", async () => {
  const { socket, client } = await connected();
  const listener = vi.fn();
  const stop = client.onEvent(listener);
  const event: EngineEvent = { type: "projectChanged", path: "/a" };
  socket.receive({ jsonrpc: "2.0", method: "event", params: event });
  stop();
  socket.receive({ jsonrpc: "2.0", method: "event", params: event });
  expect(listener.mock.calls).toEqual([[event]]);
});

it("fails calls when the engine is gone", async () => {
  const { client } = await connected();
  const closed = vi.fn();
  client.onClose(closed);
  const call = client.call("engine.info", {});
  client.close();
  await expect(call).rejects.toThrow("not connected");
  await expect(client.call("engine.info", {})).rejects.toThrow("not connected");
  expect(closed).toHaveBeenCalled();
  const refused = new FakeSocket();
  const connecting = EngineClient.connect(refused as unknown as EngineSocket);
  refused.close();
  await expect(connecting).rejects.toThrow("not connected");
});

it("carries the token beside the name of the protocol", () => {
  expect(tokenIn(subprotocolsOf("abc").join(", "))).toBe("abc");
  expect(tokenIn("probevia")).toBeUndefined();
  expect(tokenIn(undefined)).toBeUndefined();
});

it("accepts changes to known parts of the config only", () => {
  const { "project.update": schema } = methodParams;
  const change = (...path: string[]) =>
    schema.safeParse({ path: "/a", changes: [{ path, value: 1 }] }).success;
  expect(change("settings", "retries")).toBe(true);
  expect(change("name")).toBe(true);
  expect(change("other")).toBe(false);
  expect(isMethod("engine.info")).toBe(true);
  expect(isMethod("toString")).toBe(false);
});
