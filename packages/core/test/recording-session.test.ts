import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ElementKind, Step } from "@probevia/schema";
import { expect, it, vi } from "vitest";
import {
  type Driver,
  type FoundElement,
  loadProject,
  type PickedForStep,
  RecordingSession,
  type RecordingSessionOptions,
  type StepContext,
  targetFor,
  type WatchOptions,
} from "../src/index.js";
import { project as tempProject } from "./helpers.js";

const config = `version: 1
name: shop
targets:
  web: { baseUrl: "https://shop.example.com/app/" }
  admin: { baseUrl: "https://admin.example.com" }
environments:
  dev: { variables: { word: หมวก } }
`;

const element = (name: string, picture?: string): FoundElement => ({
  kind: "button",
  name,
  locators: [
    { role: "button", name },
    { label: name },
    { testId: name },
    { text: name },
    { css: "main > button" },
  ],
  ...(picture ? { picture: Buffer.from(picture) } : {}),
});

async function open(
  options: Partial<RecordingSessionOptions> = {},
  execute: (step: Step, context: StepContext) => Promise<void> = async () => {},
) {
  const root = await tempProject({
    "probevia.config.yaml": config,
    ".env": "SHOP_TOKEN=very-secret\nSHORT=ab\n",
  });
  const project = await loadProject({ cwd: root });
  let watched: WatchOptions | undefined;
  const modes: string[] = [];
  const close = vi.fn(async () => {});
  const executed: Step[] = [];
  const driver: Driver = {
    open: () => Promise.reject(new Error("not used")),
    watch: async (given) => {
      watched = given;
      return {
        execute: async (step, context) => {
          executed.push(step);
          await execute(step, context);
        },
        screenshot: async () => new Uint8Array(),
        setMode: async (mode) => {
          modes.push(mode);
        },
        tryLocator: async (locator) => ({
          count: 2,
          better: [locator, { text: "very-secret" }, { css: "a" }],
        }),
        close,
      };
    },
  };
  const changed = vi.fn();
  const pointed = vi.fn();
  const picked = vi.fn<(element: PickedForStep | undefined) => void>();
  const session = await RecordingSession.open({
    project,
    driver,
    target: "web",
    record: true,
    labels: {} as Record<ElementKind, string>,
    events: { changed, pointed, picked },
    ...options,
  });
  const events = (watched as WatchOptions).events;
  const steps = async () => {
    await session.setStatus("recording");
    return session.state.steps;
  };
  return {
    changed,
    close,
    events,
    executed,
    modes,
    picked,
    pointed,
    root,
    session,
    steps,
  };
}

it("joins typing in one field and keeps spare locators with each step", async () => {
  const { events, steps, executed, root } = await open();
  const field = element("ค้นหา", "png");
  for (const text of ["ห", "หู", "หูฟัง"]) {
    events.action({
      type: "type",
      element: field,
      field: "1",
      text,
      password: false,
    });
  }
  events.action({ type: "click", element: element("ไป") });
  events.action({
    type: "type",
    element: field,
    field: "1",
    text: "${x}",
    password: false,
  });
  const recorded = await steps();
  expect(executed).toEqual([{ goto: "https://shop.example.com/app/" }]);
  expect(recorded).toHaveLength(4);
  expect(recorded[0]).toEqual({ goto: "/app/" });
  expect(recorded[1]).toEqual({
    type: {
      into: {
        role: "button",
        name: "ค้นหา",
        fallback: [{ label: "ค้นหา" }, { testId: "ค้นหา" }, { text: "ค้นหา" }],
      },
      text: "หูฟัง",
    },
    thumbnail: expect.stringMatching(/^\.probevia\/thumbs\/[0-9a-f]{16}\.png$/),
  });
  expect(recorded[3]).toMatchObject({ type: { text: "$${x}" } });
  const { thumbnail = "" } = recorded[1] as { thumbnail?: string };
  expect(await readFile(join(root, thumbnail), "utf8")).toBe("png");
});

it("writes every kind of action as a step", async () => {
  const { events, steps } = await open();
  events.action({ type: "press", key: "Escape" });
  events.action({ type: "press", key: "Enter", element: element("a") });
  events.action({ type: "select", element: element("b"), options: ["หนึ่ง"] });
  events.action({ type: "select", element: element("b"), options: ["1", "2"] });
  events.action({
    type: "goto",
    url: "https://shop.example.com/s?q=%E0%B8%AB&n=100%25",
  });
  events.action({ type: "goto", url: "https://shop.example.com/%E0%B8%AB" });
  events.action({ type: "goto", url: "https://pay.example.com/very-secret" });
  expect((await steps()).slice(1)).toMatchObject([
    { press: "Escape" },
    { press: { key: "Enter", into: { name: "a" } } },
    { select: { option: "หนึ่ง" } },
    { select: { option: ["1", "2"] } },
    { goto: "/s?q=%E0%B8%AB&n=100%25" },
    { goto: "/ห" },
    { goto: "https://pay.example.com/${env.SHOP_TOKEN}" },
  ]);
});

it("keeps secrets out of steps and names", async () => {
  const { events, pointed, steps, session } = await open();
  const base = { type: "type", element: element("x"), text: "" } as const;
  events.action({ ...base, field: "1", password: true });
  events.action({
    ...base,
    field: "2",
    text: "id very-secret",
    password: false,
  });
  events.action({ type: "click", element: element("very-secret") });
  events.pointed({ kind: "text", name: "very-secret" });
  events.pointed(undefined);
  const recorded = await steps();
  expect(recorded[1]).toMatchObject({ type: { text: "${env.QA_PASSWORD}" } });
  expect(recorded[2]).toMatchObject({
    type: { text: "id ${env.SHOP_TOKEN}" },
  });
  expect(recorded[3]).toEqual({ click: { css: "main > button" } });
  expect(pointed.mock.calls).toEqual([
    [{ kind: "text", name: "••••" }],
    [undefined],
  ]);
  expect(session.state.problems).toEqual(["password"]);
});

it("reports a step without any locator instead of writing it", async () => {
  const { events, steps, session } = await open();
  events.action({ type: "click", element: { ...element("a"), locators: [] } });
  events.problem("dialog");
  events.problem("dialog");
  expect(await steps()).toHaveLength(1);
  expect(session.state.problems.toSorted()).toEqual(["dialog", "lostElement"]);
});

it("counts only the time spent recording", async () => {
  const { session, modes } = await open();
  await session.setStatus("paused");
  const { recordedMs } = session.state;
  await new Promise((done) => setTimeout(done, 30));
  expect(session.state.recordedMs).toBe(recordedMs);
  await session.setStatus("recording");
  expect(modes).toEqual(["record", "off", "record"]);
});

it("returns to what it did before once an element is picked", async () => {
  const { events, session, modes, picked } = await open();
  const details = { text: "ราคา ${x}", visible: true, enabled: false };
  await session.setStatus("picking");
  events.picked({ ...element("a", "png"), ...details, value: "1" });
  await vi.waitFor(() => expect(session.state.status).toBe("recording"));
  expect(modes).toEqual(["record", "pick", "record"]);
  expect(picked).toHaveBeenCalledWith({
    kind: "button",
    name: "a",
    locator: expect.objectContaining({ role: "button" }),
    text: "ราคา $${x}",
    value: "1",
    visible: true,
    enabled: false,
    thumbnail: expect.any(String),
  });
  await session.setStatus("paused");
  await session.setStatus("picking");
  events.picked(undefined);
  await vi.waitFor(() => expect(session.state.status).toBe("paused"));
  expect(picked).toHaveBeenLastCalledWith(undefined);
});

it("adds and removes steps by hand", async () => {
  const { session } = await open();
  session.add({ screenshot: "หน้าแรก" });
  session.remove(0);
  expect(session.state.steps).toEqual([{ screenshot: "หน้าแรก" }]);
});

it("tries a locator with its variables filled in", async () => {
  const { session } = await open({ variables: { word: "ร่ม" } });
  expect(await session.tryLocator({ text: "${word}" })).toEqual({
    count: 2,
    better: [{ text: "ร่ม" }, { css: "a" }],
  });
  await expect(session.tryLocator({ text: "${none}" })).rejects.toThrow("none");
  await session.close();
  await expect(session.tryLocator({ text: "a" })).rejects.toThrow("ปิดไปแล้ว");
});

it("plays earlier steps first, up to one it cannot play", async () => {
  const replay: Step[] = [
    { goto: "/cart" },
    { click: { text: "${word}" } },
    { shell: { run: "npm run seed" } },
    { click: { text: "ต่อ" } },
  ];
  const { executed, session } = await open({ replay });
  expect(executed).toEqual([{ goto: "/cart" }, { click: { text: "หมวก" } }]);
  expect(session.state).toMatchObject({
    status: "recording",
    steps: [],
    replayStopped: { step: { shell: { run: "npm run seed" } } },
  });
  const broken = await open({ replay }, async () => {
    throw new Error("ไม่พบ very-secret");
  });
  expect(broken.session.state.replayStopped).toEqual({
    step: { goto: "/cart" },
    message: "ไม่พบ ••••",
  });
});

it("closes the browser when the first page does not open", async () => {
  await expect(
    open({}, async () => {
      throw new Error("เปิดไม่ได้ very-secret");
    }),
  ).rejects.toThrow("เปิดไม่ได้ ••••");
  await expect(open({ url: "http://" })).rejects.toThrow("แบบเต็ม");
});

it("only opens the page when nothing is recorded", async () => {
  const { session, executed, modes } = await open({
    record: false,
    url: "https://shop.example.com/cart",
  });
  expect(executed).toEqual([{ goto: "https://shop.example.com/cart" }]);
  expect(session.state).toMatchObject({ status: "paused", steps: [] });
  expect(modes).toEqual(["off"]);
});

it("keeps the steps after the user closes the browser", async () => {
  const { events, close, session } = await open();
  events.closed();
  await session.setStatus("recording");
  expect(session.state).toMatchObject({ status: "closed" });
  expect(session.state.steps).toHaveLength(1);
  expect(close).toHaveBeenCalled();
});

it("needs a driver that can record", async () => {
  await expect(
    open({ driver: { open: () => Promise.reject(new Error("no")) } }),
  ).rejects.toThrow("อัดการใช้งานไม่ได้");
});

it("finds the target that a URL belongs to", () => {
  const targets = {
    web: { baseUrl: "https://shop.example.com/app" },
    broken: { baseUrl: "?" },
  };
  expect(targetFor("https://shop.example.com/x", targets)).toBe("web");
  expect(targetFor("https://other.example.com", targets)).toBeUndefined();
});

it("puts the answer to a dialog before the step that opened it", async () => {
  const { events, steps } = await open();
  const click = (name: string) =>
    events.action({ type: "click", element: element(name) });
  click("ลบ");
  events.action({ type: "dialog", accepted: true });
  click("ลบอีก");
  events.action({ type: "dialog", accepted: false });
  click("เปลี่ยนชื่อ");
  events.action({ type: "dialog", accepted: true, text: "very-secret" });
  click("ล้างชื่อ");
  events.action({ type: "dialog", accepted: true, text: "" });
  expect((await steps()).map((step) => Object.values(step)[0])).toMatchObject([
    "/app/",
    "accept",
    { name: "ลบ" },
    "dismiss",
    { name: "ลบอีก" },
    { answer: "accept", text: "${env.SHOP_TOKEN}" },
    { name: "เปลี่ยนชื่อ" },
    { answer: "accept", text: "" },
    { name: "ล้างชื่อ" },
  ]);
});

it("writes a change of tab, but not while paused", async () => {
  const { events, session } = await open();
  events.action({ type: "tab", number: 2 });
  await session.setStatus("paused");
  events.action({ type: "tab", number: 1 });
  expect(session.state.steps).toEqual([{ goto: "/app/" }, { tab: 2 }]);
});

it("reads values and makes unique ones while it plays earlier steps", async () => {
  const { executed, session } = await open(
    {
      replay: [
        { read: { from: { css: "p" }, saveAs: "token" } },
        { goto: "/${token}/${unique.number}" },
      ],
    },
    async (step, { saveValue }) => {
      if ("read" in step) saveValue(step.read.saveAs, "A-1");
    },
  );
  expect(session.state.replayStopped).toBeUndefined();
  expect(executed.at(-1)).toEqual({
    goto: expect.stringMatching(/^\/A-1\/[0-9]{10}$/),
  });
});
