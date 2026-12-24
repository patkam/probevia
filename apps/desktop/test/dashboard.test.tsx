// @vitest-environment jsdom

import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { topOf } from "../src/features/dashboard/daily-results.js";
import { button, fakeDriver, folder, nav, openApp } from "./open-app.js";

const config = "version: 1\nname: ร้าน\nsettings: { browser: chromium }\n";
const yaml = (name: string) =>
  `name: ${name}\nsteps:\n  - goto: https://example.com\n  - press: Enter\n`;

interface Ran {
  file: string;
  name: string;
  status?: "passed" | "failed";
  row?: number;
  step?: boolean;
  error?: string;
}

function run(number: number, daysAgo: number, tests: Ran[]) {
  const now = new Date();
  const startedAt = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo,
    0,
    0,
    number,
  ).toISOString();
  const reports = tests.map(({ status = "passed", step, row, ...test }) => ({
    ...test,
    tags: [],
    browser: "chromium",
    status,
    startedAt,
    durationMs: 3000,
    steps: step
      ? ["passed", "failed"].map((result) => ({
          description: "",
          line: 3,
          column: 5,
          status: result,
          durationMs: 1,
          screenshots: [],
        }))
      : [],
    ...(row === undefined
      ? {}
      : { row: { number: row, label: "", file: "a.csv", line: row + 1 } }),
  }));
  const results = {
    version: 2,
    id: `0b0a7a6e-7f0b-4a55-9f0c-1f1f5f0a000${number}`,
    status: tests.some(({ status }) => status === "failed")
      ? "failed"
      : "passed",
    startedAt,
    durationMs: 9000,
    capture: {
      screenshots: "on-failure",
      video: "off",
      network: false,
      storage: false,
    },
    tests: reports,
  };
  const name = `2026010${number}-000000-00000${number}`;
  return {
    [`probevia-results/${name}/results.json`]: JSON.stringify(results),
  };
}

const cart = { file: "tests/cart.probe.yaml", name: "ตะกร้า" };
const login = { file: "tests/login.probe.yaml", name: "เข้าสู่ระบบ" };
const pay = { file: "tests/pay.probe.yaml", name: "จ่ายเงิน" };

const projectWith = (files: Record<string, string>) =>
  folder({
    "probevia.config.yaml": config,
    ...Object.fromEntries(
      [cart, login, pay].map(({ file, name }) => [file, yaml(name)]),
    ),
    ...files,
  });

const failed = { status: "failed" } as const;

it("sums up the last days and lists what to look at first", async () => {
  const path = await projectWith({
    "tests/new.probe.yaml": yaml("ค้นหา"),
    ...run(1, 10, [login, cart]),
    ...run(2, 2, [cart, login]),
    ...run(3, 1, [{ ...cart, ...failed }, login]),
    ...run(4, 0, [
      cart,
      { ...login, ...failed, step: true, error: "กดไม่ได้\nรายละเอียด" },
      { ...pay, ...failed, row: 2 },
    ]),
  });
  const { user } = await openApp({ projects: [path], stayOnDashboard: true });
  await screen.findByRole("heading", { name: "ภาพรวม" });
  await screen.findByText("ผ่าน 4 จาก 7 ครั้ง");
  screen.getByText("57%");
  screen.getByText("จากเทสต์ทั้งหมด 4");
  screen.getByText("ผลสลับผ่านและพัง หรือผ่านหลังลองใหม่");
  screen.getByText("ต่อเทสต์ · ทั้งรอบ 9 วินาที");
  const days = screen.getByRole("list", { name: "ผลการรันรายวัน" });
  expect(within(days).getAllByRole("listitem")).toHaveLength(7);
  within(days).getByLabelText(/ผ่าน 1 พัง 2$/);

  const look = screen.getByRole("list", { name: "ควรดูก่อน" });
  expect(
    within(look)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual([
    "พังเข้าสู่ระบบพังที่ step 2 กดไม่ได้ดูผล",
    "พังจ่ายเงินพังในการรันล่าสุดดูผล",
    "ไม่นิ่งตะกร้าผ่าน 2 จาก 3 ครั้งในช่วงนี้แก้ step",
    "ยังไม่รันค้นหายังไม่เคยรันรัน",
  ]);

  await user.click(screen.getByRole("button", { name: "14 วัน" }));
  await screen.findByText("ผ่าน 6 จาก 9 ครั้ง");
  expect(
    within(screen.getByRole("list", { name: "ผลการรันรายวัน" })).getAllByRole(
      "listitem",
    ),
  ).toHaveLength(14);

  await user.click(await button("แก้ step ตะกร้า"));
  await screen.findByRole("heading", { name: "ตะกร้า" });
  await user.click(nav("ภาพรวม"));
  await user.click(await button("ดูผล จ่ายเงิน"));
  await screen.findByRole("heading", { name: /จ่ายเงิน/ });
  await user.click(nav("ภาพรวม"));
  const recent = await screen.findByRole("list", { name: "รันล่าสุด" });
  expect(within(recent).getAllByRole("listitem")).toHaveLength(4);
  await user.click(
    within(recent).getAllByRole("button")[0] as HTMLButtonElement,
  );
  await screen.findByRole("button", { name: /Export/ });
});

it("runs a test that never ran, then says that nothing needs a look", async () => {
  const path = await folder({
    "probevia.config.yaml": config,
    [cart.file]: yaml(cart.name),
  });
  const { user } = await openApp({
    projects: [path],
    stayOnDashboard: true,
    language: "en",
    driver: fakeDriver(),
  });
  await user.click(await button("Run ตะกร้า"));
  await screen.findByText("All passed");
  await user.click(nav("Dashboard"));
  await screen.findByText("No tests need a look right now");
  screen.getByText("Every test passed in its latest run");
  screen.getByText("100%");
  screen.getByText("Passed 1 of 1 times");
});

it("offers to record the first test in an empty project", async () => {
  const path = await folder({ "probevia.config.yaml": config });
  const { user } = await openApp({ projects: [path], stayOnDashboard: true });
  await screen.findByText("ยังไม่มีข้อมูลให้ดู");
  await user.click(await button("อัดเทสต์แรก"));
  await screen.findByRole("heading", { name: "อัดเทสต์ใหม่" });
});

it("says why the numbers cannot be read", async () => {
  const path = await folder({ "probevia.config.yaml": "nam: x\n" });
  await openApp({ projects: [path], stayOnDashboard: true });
  await screen.findByText(/"nam"/);
});

it("ends the scale of the chart at a round number", () => {
  const top = (passed: number, failed: number) =>
    topOf([{ day: "2026-12-23", passed, failed }]);
  expect([top(0, 0), top(3, 2), top(10, 0), top(30, 7), top(95, 4)]).toEqual([
    4, 6, 10, 40, 100,
  ]);
});
