import type { Driver, PickedElement, WatchOptions } from "@probevia/core";
import type { Debugging, EngineEvent, ParamsOf } from "@probevia/protocol";
import { elementKinds, type Step } from "@probevia/schema";
import { expect, it, vi } from "vitest";
import { engine, fakeDriver, shop } from "./helpers.js";

const labels = Object.fromEntries(
  elementKinds.map((kind) => [kind, kind]),
) as ParamsOf<"debug.start">["labels"];

const save: PickedElement = {
  kind: "button",
  name: "Save",
  locators: [{ role: "button", name: "Save" }],
  text: "Save",
  visible: true,
  enabled: true,
};

const file = "tests/login.probe.yaml";
const login = `name: login
data: data/users.csv
steps:
  - goto: /
  - { use: enter, with: { password: "\${env.QA_PASSWORD}" } }
  - click: { text: "\${user}" }
`;
const files = {
  [file]: login,
  "flows/enter.flow.yaml":
    'name: Enter\nparams: { password: }\nsteps:\n  - type: { into: { label: Password }, text: "${password}" }\n',
  "data/users.csv": "user\nann\nbee\n",
  ".env": "QA_PASSWORD=very-secret",
  "tests/code.probe.ts":
    'import { test } from "@probevia/test";\ntest("code", async () => {});\n',
};

async function debugging(execute: (step: Step) => Promise<void>) {
  const watched: WatchOptions[] = [];
  const driver: Driver = {
    ...fakeDriver(),
    watch: async (options) => {
      watched.push(options);
      return {
        execute,
        screenshot: async () => new Uint8Array(),
        setMode: async () => {},
        tryLocator: async () => ({ count: 1, better: [] }),
        close: async () => {},
      };
    },
  };
  const { client, events, next } = await engine({ driver });
  const path = await shop(files);
  const last = () =>
    events.findLast((event) => event.type === "debugChanged")?.debug;
  const reach = async (wanted: Partial<Debugging>) => {
    await vi.waitFor(() => expect(last()).toMatchObject(wanted));
    return last();
  };
  const start = (params: Partial<ParamsOf<"debug.start">> = {}) =>
    client.call("debug.start", {
      path,
      file,
      breakpoints: [],
      labels,
      ...params,
    });
  return { client, events, next, path, reach, start, watched };
}

const place = (index: number) => ({ phase: "steps" as const, index });

it("runs one step at a time, without any secret or history", async () => {
  const executed: Step[] = [];
  const { client, events, path, reach, start, watched } = await debugging(
    async (step) => {
      executed.push(step);
      if ("click" in step && "text" in step.click && step.click.text === "bee")
        throw new Error("ไม่พบไฟล์ very-secret");
    },
  );
  await start({ row: 2, environment: "staging", breakpoints: [place(2)] });
  await reach({
    status: "paused",
    next: { ...place(0), isFirst: true, flows: [], step: { goto: "/" } },
  });
  expect(watched[0]?.baseUrl).toBe("https://staging.example.com");
  await client.call("debug.resume", { until: "nextStep", changes: [] });
  expect(
    await reach({ next: expect.objectContaining(place(1)) }),
  ).toMatchObject({
    path,
    file,
    browser: "chromium",
    row: { number: 2 },
    passed: [place(0)],
    next: { flows: ["Enter"] },
  });
  await client.call("debug.breakpoints", { breakpoints: [] });
  await client.call("debug.resume", { until: "breakpoint", changes: [] });
  await vi.waitFor(() => expect(executed).toHaveLength(3));
  const failed = await reach({ status: "paused" });
  expect(failed?.next).toMatchObject({
    ...place(2),
    error: { key: "ไม่พบไฟล์ {0}", params: ["••••"] },
  });
  await expect(
    client.call("debug.resume", {
      until: "nextStep",
      changes: [{ ...place(2), step: { click: { text: "${nobody}" } } }],
    }),
  ).rejects.toMatchObject({ reason: "problems" });
  await client.call("debug.resume", {
    until: "breakpoint",
    changes: [{ ...place(2), step: { click: { text: "Save" } } }],
  });
  await reach({ status: "done" });
  expect(executed.at(-1)).toEqual({ click: { text: "Save" } });
  expect(JSON.stringify(events)).not.toContain("very-secret");
  await client.call("debug.stop", {});
  await reach({ status: "closed" });
  const { total } = await client.call("project.runs", { path, limit: 5 });
  expect(total).toBe(0);
  await client.call("debug.stop", {});
  await expect(
    client.call("debug.pick", { picking: true }),
  ).rejects.toMatchObject({ reason: "invalidRequest" });
});

it("points at the page while it waits", async () => {
  const { client, next, reach, start, watched } = await debugging(
    async () => {},
  );
  await start();
  await reach({ status: "paused" });
  await client.call("debug.pick", { picking: true });
  await reach({ status: "picking" });
  const { events } = watched[0] as WatchOptions;
  events.pointed({ kind: "button", name: "Save" });
  expect(await next("debugPointed")).toMatchObject({
    element: { name: "Save" },
  });
  events.pointed(undefined);
  events.picked(save);
  expect(await next("debugPicked")).toMatchObject({
    element: { locator: { role: "button", name: "Save" } },
  });
  events.picked(undefined);
  await reach({ status: "paused" });
  expect(
    await client.call("debug.tryLocator", { locator: { text: "Save" } }),
  ).toEqual({ count: 1, better: [] });
});

it("takes turns with other runs", async () => {
  const { client, next, path, reach, start } = await debugging(async () => {});
  const run = () =>
    client.call("run.start", {
      path,
      files: ["tests/smoke.probe.yaml"],
      language: "th",
    });
  await start();
  await reach({ status: "paused" });
  await expect(run()).rejects.toMatchObject({ reason: "busy" });
  await expect(start()).rejects.toMatchObject({ reason: "busy" });
  await client.call("debug.resume", { until: "breakpoint", changes: [] });
  await reach({ status: "done" });
  await run();
  await reach({ status: "closed" });
  await expect(start()).rejects.toMatchObject({ reason: "busy" });
  await next("runFinished");
});

it("says why it cannot start", async () => {
  const { client, events } = await engine();
  const path = await shop(files);
  const start = (name: string) =>
    client.call("debug.start", { path, file: name, breakpoints: [], labels });
  await expect(start("tests/none*")).rejects.toMatchObject({
    reason: "noTests",
  });
  await expect(start("tests/code.probe.ts")).rejects.toBeDefined();
  await start(file);
  const isBroken = (event: EngineEvent) =>
    event.type === "debugChanged" && event.debug.error !== undefined;
  await vi.waitFor(() =>
    expect(events.find(isBroken)).toMatchObject({
      debug: {
        status: "closed",
        error: { key: "browser นี้ run ทีละ step ไม่ได้" },
      },
    }),
  );
  const ends = events.filter(
    (event) => event.type === "debugChanged" && event.debug.status === "closed",
  );
  expect(ends).toHaveLength(1);
});
