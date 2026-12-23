import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type Driver,
  type FoundElement,
  parseTest,
  type WatchOptions,
} from "@probevia/core";
import type { EngineEvent, ParamsOf } from "@probevia/protocol";
import { elementKinds, type Step } from "@probevia/schema";
import { expect, it, vi } from "vitest";
import { engine, fakeDriver, shop, writeFiles } from "./helpers.js";

const labels = Object.fromEntries(
  elementKinds.map((kind) => [kind, kind]),
) as ParamsOf<"record.start">["labels"];

const search: FoundElement = {
  kind: "button",
  name: "ค้นหา",
  locators: [{ role: "button", name: "ค้นหา" }, { css: "main > button" }],
  picture: Buffer.from("picture"),
};

function watching(execute: (step: Step) => Promise<void> = async () => {}) {
  const watched: WatchOptions[] = [];
  const closed = vi.fn(async () => {});
  const driver: Driver = {
    ...fakeDriver(),
    watch: async (options) => {
      watched.push(options);
      return {
        execute,
        screenshot: async () => new Uint8Array(),
        setMode: async () => {},
        tryLocator: async () => ({ count: 3, better: search.locators }),
        close: closed,
      };
    },
  };
  return { driver, watched, closed };
}

const lastRecording = (events: readonly EngineEvent[]) =>
  events.findLast((event) => event.type === "recordingChanged")?.recording;

it("records into a new test with pictures in the project", async () => {
  const { driver, watched, closed } = watching();
  const { client, events, next } = await engine({ driver });
  const path = await shop();
  await client.call("record.start", {
    path,
    url: "https://shop.example.com/cart",
    record: true,
    labels,
  });
  expect(lastRecording(events)).toMatchObject({
    path,
    status: "recording",
    steps: [{ goto: "/cart" }],
  });
  watched[0]?.events.action({ type: "click", element: search });
  await vi.waitFor(() => expect(lastRecording(events)?.steps).toHaveLength(2));
  await client.call("record.add", { step: { screenshot: "cart" } });
  await client.call("record.add", { step: { wait: "1s" } });
  await client.call("record.remove", { index: 3 });
  await client.call("record.status", { status: "picking" });
  watched[0]?.events.pointed({ kind: "button", name: "ค้นหา" });
  watched[0]?.events.picked({
    ...search,
    text: "ค้นหา",
    visible: true,
    enabled: true,
  });
  expect(await next("elementPointed")).toMatchObject({
    element: { name: "ค้นหา" },
  });
  const { element } = await next("elementPicked");
  expect(element).toMatchObject({
    locator: { role: "button", fallback: [{ css: "main > button" }] },
  });
  expect(
    await client.call("record.tryLocator", { locator: { text: "ค้นหา" } }),
  ).toMatchObject({ count: 3 });

  const { file } = await client.call("record.save", { name: "ค้นหาสินค้า" });
  expect(closed).toHaveBeenCalled();
  const source = await readFile(join(path, file), "utf8");
  const { steps } = parseTest(file, source).test;
  expect(steps).toMatchObject([
    { goto: "/cart" },
    { click: { role: "button", name: "ค้นหา" } },
    { screenshot: "cart" },
  ]);
  const thumbnail = (steps[1] as { thumbnail: string }).thumbnail;
  expect(
    await client.call("thumbnail.read", { path, file: thumbnail }),
  ).toEqual({
    image: `data:image/png;base64,${Buffer.from("picture").toString("base64")}`,
  });
  await expect(
    client.call("record.save", { name: "again" }),
  ).rejects.toMatchObject({ reason: "invalidRequest" });
});

it("tells which earlier step it could not play", async () => {
  const { driver, watched, closed } = watching(async (step) => {
    if ("click" in step) throw new Error("ไม่พบไฟล์ a.txt");
  });
  const { client, events } = await engine({ driver });
  const path = await shop();
  await client.call("record.start", {
    path,
    environment: "staging",
    target: "web",
    variables: { word: "หมวก" },
    replay: [{ goto: "/" }, { click: { text: "Save" } }],
    record: false,
    labels,
  });
  expect(watched[0]?.baseUrl).toBe("https://staging.example.com");
  expect(lastRecording(events)).toMatchObject({
    status: "paused",
    replayStopped: {
      step: { click: { text: "Save" } },
      message: { key: "ไม่พบไฟล์ {0}" },
    },
  });
  await client.call("record.start", { path, record: false, labels });
  expect(closed).toHaveBeenCalledTimes(1);
  await client.call("record.close", {});
  expect(closed).toHaveBeenCalledTimes(2);
  await client.call("record.close", {});
});

it("goes on from a test in the project with its site and variables", async () => {
  const executed: Step[] = [];
  const { driver, watched } = watching(async (step) => {
    executed.push(step);
  });
  const { client, events } = await engine({ driver });
  const file = "tests/find.probe.yaml";
  const path = await shop({
    [file]:
      "name: a\ntarget: web\nvariables: { word: หมวก }\nsteps:\n  - goto: /\n",
  });
  await client.call("record.start", {
    path,
    file,
    replay: [{ goto: "/find?q=${word}" }],
    record: true,
    labels,
  });
  expect(watched[0]?.baseUrl).toBe("https://shop.example.com");
  expect(executed).toEqual([{ goto: "/find?q=หมวก" }]);
  expect(lastRecording(events)?.steps).toEqual([]);
  watched[0]?.events.action({ type: "press", key: "Escape" });
  expect(await client.call("record.close", {})).toEqual({
    steps: [{ press: "Escape" }],
  });
  expect(await client.call("record.close", {})).toEqual({ steps: [] });
});

it("plays reusable steps with the values that a test sends", async () => {
  const executed: Step[] = [];
  const { driver, watched } = watching(async (step) => {
    executed.push(step);
  });
  const { client } = await engine({ driver });
  const file = "flows/login.flow.yaml";
  const flow =
    "name: login\nparams:\n  user:\n  lang: th\nsteps:\n  - goto: /\n";
  const replay: Step[] = [{ goto: "/${lang}/${user}/${shop}" }];
  const path = await shop({ [file]: flow });
  const start = async () => {
    await client.call("record.start", {
      path,
      file,
      replay,
      variables: { shop: "main" },
      record: true,
      labels,
    });
    return executed.at(-1);
  };
  expect(await start()).toEqual({ goto: "/th//main" });
  await writeFiles(path, {
    "tests/a.probe.yaml":
      'name: a\ntarget: web\nvariables: { who: qa }\nsteps:\n  - goto: /\n  - use: login\n    with: { user: "${who}-1" }\n',
  });
  expect(await start()).toEqual({ goto: "/th/qa-1/main" });

  watched.at(-1)?.events.action({ type: "press", key: "Escape" });
  const saved = await client.call("record.save", { name: "ออก", as: "flow" });
  expect(saved.file).toMatch(/^flows\/.*\.flow\.yaml$/);
  expect(await client.call("flow.open", { path, ...saved })).toMatchObject({
    name: "ออก",
    steps: [{ step: { press: "Escape" } }],
  });
});

it("can start again after a start that failed", async () => {
  const { driver } = watching();
  const { client, events } = await engine({ driver });
  const path = await shop();
  await expect(
    client.call("record.start", { path, url: "http://", record: true, labels }),
  ).rejects.toThrow();
  await client.call("record.start", { path, record: true, labels });
  expect(lastRecording(events)?.status).toBe("recording");
});

it("reads pictures from the picture folder only", async () => {
  const { client } = await engine();
  const path = await shop({ "secret.png": "x", ".probevia/thumbs/a.txt": "x" });
  for (const file of [
    "secret.png",
    ".probevia/thumbs/../../secret.png",
    ".probevia/thumbs/a.txt",
    ".probevia/thumbs/none.png",
    "/etc/passwd",
  ]) {
    expect(await client.call("thumbnail.read", { path, file })).toEqual({
      image: null,
    });
  }
});
