// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadProject, prepareRun } from "@probevia/core";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import {
  type FakeMockvia,
  startMockvia,
} from "../../../packages/core/test/fake-mockvia.js";
import { teamServer, token } from "../../../packages/core/test/team-server.js";
import {
  button,
  folder,
  nav,
  openApp,
  pick,
  shop,
  typeInto,
} from "./open-app.js";

let mockvia: FakeMockvia | undefined;

afterEach(async () => {
  await mockvia?.close();
  mockvia = undefined;
});

const configured = async (path: string, envName?: string) =>
  (await loadProject({ cwd: path, ...(envName ? { envName } : {}) })).config
    .mockvia;

async function openCard(path: string) {
  const app = await openApp({ projects: [path] });
  await app.user.click(nav("ตั้งค่า"));
  const card = within(
    await screen.findByRole("region", { name: "Mockvia ตอบแทน API จริง" }),
  );
  return { ...app, card };
}

it("turns Mockvia on, tests it and fills the list from its mocks", async () => {
  mockvia = await startMockvia();
  const path = await shop();
  const { user, card } = await openCard(path);
  expect(card.queryByLabelText("URL ของ Mockvia")).toBeNull();
  await user.click(card.getByLabelText("ใช้ Mockvia"));
  await typeInto(
    user,
    await card.findByLabelText("URL ของ Mockvia"),
    mockvia.url,
  );
  await waitFor(async () =>
    expect(await configured(path)).toMatchObject({ url: mockvia?.url }),
  );
  expect(card.getByText(/ยังไม่มีรายการ/)).toBeTruthy();
  await user.click(card.getByRole("button", { name: "ทดสอบการเชื่อมต่อ" }));
  await card.findByText("โปรเจกต์ shop-demo มี 2 mock");

  await user.click(card.getByRole("button", { name: "เติมจาก mock ที่มี" }));
  await card.findByText("**/carts/*");
  await user.click(card.getByRole("button", { name: "เติมจาก mock ที่มี" }));
  await card.findByText("ทุก mock อยู่ในรายการแล้ว");
  await user.click(card.getByRole("button", { name: /\*\*\/login/ }));
  const pattern = card.getByLabelText("รูปแบบ URL ใหม่");
  await user.type(pattern, "api.example.com{Enter}");
  await card.findByText("ต้องขึ้นต้นด้วย http://, https:// หรือ **");
  await typeInto(user, pattern, "**/carts/*");
  await card.findByText("มีชื่อนี้แล้ว");
  await typeInto(user, pattern, "https://api.example.com/**");
  await user.click(card.getByLabelText(/ให้เทสต์พังเมื่อไม่มี mock/));
  await waitFor(async () =>
    expect(await configured(path)).toMatchObject({
      intercept: ["**/carts/*", "https://api.example.com/**"],
      strict: true,
    }),
  );
  await user.click(card.getByLabelText("ใช้ Mockvia"));
  await waitFor(async () => expect(await configured(path)).toBeUndefined());
});

it("sets one environment apart from the project", async () => {
  const path = await shop();
  const { user, card } = await openCard(path);
  await user.click(card.getByLabelText("ใช้ Mockvia"));
  await card.findByLabelText("URL ของ Mockvia");
  await pick(user, "ตั้งค่าของ", "staging");
  await card.findByText(/ใช้ค่าเดียวกับทั้งโปรเจกต์/);
  await user.click(card.getByLabelText("ใช้ Mockvia"));
  await waitFor(async () =>
    expect(await configured(path, "staging")).toBeUndefined(),
  );
  expect(await configured(path, "dev")).toBeDefined();
  await user.click(
    await card.findByRole("button", { name: "กลับไปใช้ค่าของทั้งโปรเจกต์" }),
  );
  await waitFor(async () =>
    expect(await configured(path, "staging")).toBeDefined(),
  );
});

it("says what to do when Mockvia is closed", async () => {
  const path = await folder({
    "probevia.config.yaml":
      'version: 1\nname: shop\nmockvia: { url: "http://127.0.0.1:1" }\n',
  });
  const { user, card } = await openCard(path);
  await user.click(card.getByRole("button", { name: "เติมจาก mock ที่มี" }));
  expect((await card.findByRole("alert")).textContent).toMatch(
    /ต่อ Mockvia ที่ .* ไม่ได้ ให้เปิด project ใน Mockvia/,
  );
});

it("keeps the token of a deployed Mockvia outside the project", async () => {
  const team = await teamServer();
  const path = await folder({
    "probevia.config.yaml": `version: 1\nname: shop\nmockvia: { url: "${team.url}" }\n`,
  });
  const { user, card, kept } = await openCard(path);
  const check = async () =>
    user.click(card.getByRole("button", { name: "ทดสอบการเชื่อมต่อ" }));
  await check();
  await card.findByText(/ต้องใช้ token ให้ใส่ในหน้าตั้งค่า/);
  await typeInto(user, card.getByLabelText("Token ของ Mockvia"), token);
  await card.findByText("เก็บ token แล้ว");
  expect(card.queryByText(/ต้องใช้ token/)).toBeNull();
  expect(kept.get(team.url)).toBe(token);
  expect(card.queryByDisplayValue(token)).toBeNull();
  expect(
    await readFile(join(path, "probevia.config.yaml"), "utf8"),
  ).not.toMatch(/token/);
  await check();
  await card.findByText("โปรเจกต์ shop-demo มี 2 mock");
  await user.click(card.getByRole("button", { name: "ลบ token" }));
  await waitFor(() => expect(card.queryByText("เก็บ token แล้ว")).toBeNull());
  expect(kept.size).toBe(0);
  await check();
  await card.findByText(/ต้องใช้ token ให้ใส่ในหน้าตั้งค่า/);
});

it("gives the kept token to the engine when the project opens", async () => {
  const team = await teamServer();
  const path = await folder({
    "probevia.config.yaml": `version: 1\nname: shop\nenvironments: { uat: { mockvia: { url: "${team.url}/" } } }\n`,
  });
  const { user } = await openApp({
    projects: [path],
    tokens: { [team.url]: token },
  });
  await user.click(nav("ตั้งค่า"));
  const card = within(
    await screen.findByRole("region", { name: "Mockvia ตอบแทน API จริง" }),
  );
  await pick(user, "ตั้งค่าของ", "uat");
  await card.findByText("เก็บ token แล้ว");
  await user.click(card.getByRole("button", { name: "ทดสอบการเชื่อมต่อ" }));
  await card.findByText("โปรเจกต์ shop-demo มี 2 mock");
});

it("says when the keychain cannot be read, and asks no token for this computer", async () => {
  const path = await folder({
    "probevia.config.yaml":
      'version: 1\nname: shop\nmockvia: { url: "https://mock.team" }\n',
  });
  const { user } = await openApp({
    projects: [path],
    platform: {
      readMockviaToken: async () => {
        throw new Error("the keychain is locked");
      },
    },
  });
  await user.click(nav("ตั้งค่า"));
  await screen.findByText("อ่าน token จาก keychain ไม่ได้");
  await typeInto(
    user,
    screen.getByLabelText("URL ของ Mockvia"),
    "http://localhost:4100",
  );
  await waitFor(() =>
    expect(screen.queryByLabelText("Token ของ Mockvia")).toBeNull(),
  );
});

const testFile = (steps: string) => ({
  "tests/a.probe.yaml": `name: เข้าสู่ระบบ\nsteps:\n${steps}`,
});

async function openEditor(url: string | undefined, steps: string) {
  const path = await folder({
    "probevia.config.yaml": `version: 1\nname: shop\n${url ? `mockvia: { url: "${url}" }\n` : ""}`,
    ...testFile(steps),
  });
  const app = await openApp({ projects: [path] });
  await app.user.click(await button("เข้าสู่ระบบ"));
  const saved = async () =>
    (await prepareRun({ cwd: path })).tests[0]?.steps ?? [];
  return { ...app, path, saved };
}

const field = (name: string) => screen.findByLabelText<HTMLInputElement>(name);

it("chooses a response or a preset from what Mockvia has", async () => {
  mockvia = await startMockvia();
  const { user, saved } = await openEditor(
    mockvia.url,
    "  - goto: https://shop.example.com\n",
  );
  await user.click(await button("Mock"));
  await user.click(
    await screen.findByRole("menuitem", { name: "ตั้ง mock ของ Mockvia" }),
  );
  await user.type(await field("Mock"), "post-log");
  await screen.findByText("ไม่มีชื่อนี้ใน Mockvia");
  await user.type(await field("Mock"), "in");
  const rules = await screen.findByRole("list", {
    name: "ถ้าไม่มีขั้นตอนนี้ mock จะเลือกเอง",
  });
  expect(rules.textContent).toBe(
    "right-password ได้ ok-200ไม่ตรงข้อไหนเลย ได้ unauthorized-401",
  );
  const response = await field("Response");
  const options = [...(response.list?.options ?? [])].map(({ value }) => value);
  expect(options).toEqual(["ok-200", "unauthorized-401", "error-500"]);
  await user.type(response, "error-500");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect((await saved())[1]).toEqual({
      mock: { route: "post-login", response: "error-500" },
    }),
  );
  await user.click(screen.getByRole("button", { name: "ใช้ preset" }));
  await user.type(await field("Preset"), "down");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect((await saved())[1]).toEqual({ mock: { preset: "down" } }),
  );
  await user.click(screen.getByRole("button", { name: "เลือก response" }));
  expect((await field("Mock")).value).toBe("");
});

it("checks what a request sent", async () => {
  mockvia = await startMockvia();
  const { user, saved } = await openEditor(
    mockvia.url,
    "  - goto: https://shop.example.com\n",
  );
  await user.click(await button("Mock"));
  await user.click(
    await screen.findByRole("menuitem", { name: "ตรวจ request ที่ถึง mock" }),
  );
  await user.type(await field("Mock"), "post-login");
  await user.type(await field("Response ที่ต้องได้"), "ok-200");
  await user.type(await field("Matcher ที่ต้องตรง"), "right-password");
  await user.type(
    await field("Field ใน body ที่ต้องส่ง"),
    'username: demo{Enter}age: 7{Enter}code: "12"{Enter}note: a:b',
  );
  await user.type(
    await field("Query ที่ต้องส่ง"),
    "page: 2{Enter}filter: null{Enter}ids: [[1]",
  );
  await user.type(await field("จำนวนครั้ง"), "1");
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect((await saved())[1]).toEqual({
      expectMock: {
        route: "post-login",
        response: "ok-200",
        matcher: "right-password",
        body: { username: "demo", age: 7, code: "12", note: "a:b" },
        query: { page: 2, filter: "null", ids: "[1]" },
        times: 1,
      },
    }),
  );
  await user.clear(await field("Field ใน body ที่ต้องส่ง"));
  await user.clear(await field("Response ที่ต้องได้"));
  await user.click(await button("บันทึก"));
  await waitFor(async () =>
    expect((await saved())[1]).toEqual({
      expectMock: {
        route: "post-login",
        matcher: "right-password",
        query: { page: 2, filter: "null", ids: "[1]" },
        times: 1,
      },
    }),
  );
});

it("keeps the values of a step when Mockvia is closed", async () => {
  mockvia = await startMockvia();
  const { url } = mockvia;
  await mockvia.close();
  const steps =
    "  - mock: { route: post-login, response: error-500 }\n  - expectMock: { route: post-login, body: { a: true } }\n";
  const { user, path } = await openEditor(url, steps);
  await screen.findByText("ต่อ Mockvia ไม่ได้ จึงเลือกจากรายการไม่ได้");
  expect((await field("Mock")).value).toBe("post-login");
  expect((await field("Response")).value).toBe("error-500");
  expect(screen.queryByText("ไม่มีชื่อนี้ใน Mockvia")).toBeNull();
  await user.click(await button("ลองอีกครั้ง"));
  await user.click(screen.getByText(/ตรวจว่ามี request ถึง mock/));
  expect((await field("Field ใน body ที่ต้องส่ง")).value).toBe("a: true");
  expect(await readFile(join(path, "tests/a.probe.yaml"), "utf8")).toContain(
    steps,
  );
});

it("leads to the settings when the project does not use Mockvia", async () => {
  const { user } = await openEditor(
    undefined,
    "  - mock: { preset: down }\n    enabled: false\n",
  );
  await screen.findByText("โปรเจกต์นี้ยังไม่เปิดใช้ Mockvia");
  await user.click(await button("เปิดหน้าตั้งค่า"));
  await screen.findByRole("region", { name: "Mockvia ตอบแทน API จริง" });
});
