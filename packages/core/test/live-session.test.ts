import type { SimpleLocator, Step } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  type Driver,
  LiveSession,
  loadProject,
  type StepContext,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
targets: { web: { baseUrl: "https://shop.example.com" } }
environments: { dev: { variables: { keyword: หูฟัง } } }
settings: { timeout: 1s }
`;

interface Behaviour {
  execute?(step: Step, context: StepContext): Promise<void>;
  suggested?: SimpleLocator[];
  snapshot?: boolean;
}

async function open({ execute, suggested, snapshot = true }: Behaviour = {}) {
  const dir = await project({
    "probevia.config.yaml": config,
    ".env": "QA_EMAIL=qa@example.com\n",
  });
  const done: Step[] = [];
  let closed = false;
  const driver: Driver = {
    open: async () => ({
      execute: async (step, context) => {
        await execute?.(step, context);
        done.push(step);
      },
      screenshot: async () => new Uint8Array(),
      ...(suggested ? { suggestLocators: async () => suggested } : {}),
      ...(snapshot
        ? {
            snapshot: async () => ({
              url: "https://shop.example.com/?email=qa@example.com",
              title: "qa@example.com",
              lines: ["- qa@example.com"],
            }),
          }
        : {}),
      close: async () => {
        closed = true;
      },
    }),
  };
  const pictures: string[] = [];
  const loaded = await loadProject({ cwd: dir });
  const session = await LiveSession.open({
    project: loaded,
    driver,
    saveScreenshot: async (name) => {
      pictures.push(name);
    },
  });
  return { session, done, pictures, isClosed: () => closed };
}

it("runs a step with real values and records it as written", async () => {
  const { session, done } = await open();
  const step: Step = {
    type: { into: { label: "ค้นหา" }, text: "${keyword} ${env.QA_EMAIL}" },
  };
  await session.perform(step);
  expect(done).toEqual([
    { type: { into: { label: "ค้นหา" }, text: "หูฟัง qa@example.com" } },
  ]);
  expect(session.steps).toEqual([step]);
});

it("records the most stable locator with two others", async () => {
  const { session, done } = await open({
    suggested: [
      { role: "button", name: "ราคา ${x}" },
      { label: "qa@example.com" },
      { testId: "buy" },
      { text: "ซื้อ" },
      { css: "#buy" },
    ],
  });
  await session.perform({ click: { css: "#buy" } });
  await session.perform({ click: { text: "$${x}" } });
  await session.perform({ doubleClick: { css: "#buy" } });
  expect(done[0]).toEqual({ click: { css: "#buy" } });
  expect(session.steps).toEqual([
    {
      click: {
        role: "button",
        name: "ราคา $${x}",
        fallback: [{ testId: "buy" }, { text: "ซื้อ" }],
      },
    },
    { click: { text: "$${x}" } },
    {
      doubleClick: {
        role: "button",
        name: "ราคา $${x}",
        fallback: [{ testId: "buy" }, { text: "ซื้อ" }],
      },
    },
  ]);
});

it("does not record a password or a step that failed", async () => {
  const { session } = await open({
    execute: async (step, { typedPassword, usedFallback }: StepContext) => {
      if ("type" in step) typedPassword?.(step.type.text);
      if ("click" in step) throw new Error("พังที่ hunter22");
      usedFallback("css");
    },
  });
  const into = { label: "รหัส" };
  expect(session.hidPassword).toBe(false);
  await session.perform({ type: { into, text: "hunter22" } });
  await session.perform({ type: { into, text: "open$${sesame}" } });
  await expect(session.perform({ click: into })).rejects.toThrow("พังที่ ••••");
  expect(session.hidPassword).toBe(true);
  expect(session.steps).toEqual([
    { type: { into, text: "${env.QA_PASSWORD}" } },
    { type: { into, text: "${env.QA_PASSWORD}" } },
  ]);
});

it("saves screenshots, refuses downloads and reports unknown variables", async () => {
  const { session, pictures, isClosed } = await open({
    execute: async (step, context) => {
      if ("screenshot" in step) {
        await context.attachScreenshot("หน้าแรก", new Uint8Array());
      }
      if ("download" in step) await context.saveDownload("a", async () => {});
    },
  });
  await session.perform({ screenshot: "หน้าแรก" });
  expect(pictures).toEqual(["หน้าแรก"]);
  await expect(session.perform({ download: "a.csv" })).rejects.toThrow(
    "เฉพาะตอน run test",
  );
  const [problem] = await failure(() =>
    session.perform({ goto: "/${env.NOTHING}" }),
  );
  expect(problem?.message).toContain("env.NOTHING");
  await session.close();
  expect(isClosed()).toBe(true);
});

it("hides secrets in a snapshot", async () => {
  const { session } = await open();
  expect(await session.snapshot({ from: 0, maxTokens: 10 })).toEqual({
    url: "https://shop.example.com/?email=••••",
    title: "••••",
    lines: ["- ••••"],
  });
  const without = await open({ snapshot: false });
  await expect(
    without.session.snapshot({ from: 0, maxTokens: 10 }),
  ).rejects.toThrow("อ่านหน้าเว็บให้ AI ไม่ได้");
});

it("uses a value read from the page, and records it as written", async () => {
  const { session, done } = await open({
    execute: async (step, { saveValue }) => {
      if ("read" in step) saveValue(step.read.saveAs, "A-1");
    },
    suggested: [{ testId: "order" }],
  });
  await session.perform({ read: { from: { css: "p" }, saveAs: "token" } });
  await session.perform({ goto: "/${token}/${unique.id}" });
  expect(done[1]).toEqual({
    goto: expect.stringMatching(/^\/A-1\/[a-z0-9]+$/),
  });
  expect(session.steps).toEqual([
    {
      read: {
        from: { testId: "order" },
        saveAs: "token",
      },
    },
    { goto: "/${token}/${unique.id}" },
  ]);
});

it("forgets the answer to a dialog when the next step fails", async () => {
  const { session } = await open({
    execute: async (step) => {
      if ("press" in step) throw new Error("no dialog");
    },
  });
  await session.perform({ goto: "/" });
  await session.perform({ dialog: "accept" });
  await expect(session.perform({ press: "Enter" })).rejects.toThrow(
    "no dialog",
  );
  expect(session.steps).toEqual([{ goto: "/" }]);
});
