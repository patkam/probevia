// @vitest-environment jsdom
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import {
  button,
  fakeDriver,
  folder,
  nav,
  openApp,
  pick,
  shop,
} from "./open-app.js";

const login = `name: เข้าสู่ระบบ
steps:
  - goto: /
  - click: { text: Save }
  - click: { text: Next }
`;

it("runs a test against the chosen environment and shows each step", async () => {
  const path = await shop({ "tests/login.probe.yaml": login });
  const gate = Promise.withResolvers<void>();
  const opened: (string | undefined)[] = [];
  const driver = fakeDriver(async (step) => {
    if (!("click" in step)) return;
    await gate.promise;
    throw new Error('ไม่พบ element text "Save"');
  });
  const { user, calls } = await openApp({
    projects: [path],
    driver: {
      open: (options) => {
        opened.push(options.baseUrl);
        return driver.open(options);
      },
    },
  });
  await screen.findByText("เข้าสู่ระบบ");
  await pick(user, "Environment", "staging");
  expect(calls.saved).toMatchObject({ environments: { [path]: "staging" } });
  await user.click(await button("รัน เข้าสู่ระบบ"));
  await screen.findByRole("heading", { name: "เข้าสู่ระบบ" });
  await screen.findAllByRole("img", { name: "กำลังทำ" });
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("กำลังรัน 0/1"));
  gate.resolve();
  await screen.findByText("พัง 1 เทสต์");
  await screen.findByText(/^ไม่พบ element/);
  expect(screen.getAllByRole("img", { name: "ข้าม" })).toHaveLength(1);
  expect(opened).toEqual(["https://staging.example.com"]);
  await user.click(await button(/^พัง เข้าสู่ระบบ|^เข้าสู่ระบบ|เข้าสู่ระบบ/));
  await user.click(await button("ดูรายงาน"));
  expect(calls.reports).toEqual([
    expect.stringMatching(/probevia-results.*report\.html$/),
  ]);
  await user.click(nav("ผลการรัน"));
  await screen.findByRole("cell", { name: "staging · Chromium" });
  await screen.findByText("พัง 1 จาก 1");
  await user.click(await button("ดูการรันปัจจุบัน"));
  await screen.findByText("พัง 1 เทสต์");
  await user.click(nav("ภาพรวม"));
  await user.click(await button("ดูทั้งหมด"));
  await screen.findByRole("heading", { name: "ผลการรัน" });
});

it("runs everything in English, with a retry, and explains a missing report", async () => {
  const path = await folder({
    "probevia.config.yaml": "version: 1\nname: x\nsettings: { retries: 1 }\n",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - goto: https://example.com\n",
    "tests/b.probe.yaml": "name: b\nsteps:\n  - goto: https://example.com\n",
  });
  let tries = 0;
  const { user } = await openApp({
    projects: [path],
    language: "en",
    driver: fakeDriver(async () => {
      tries += 1;
      if (tries === 1) throw new Error("once");
    }),
    platform: { openReport: () => Promise.reject(new Error("gone")) },
  });
  await user.click(await button("Run all"));
  await screen.findByText("All passed");
  const tests = screen.getByRole("list", { name: "Tests in this run" });
  await user.click(within(tests).getAllByRole("button")[0] as HTMLElement);
  await screen.findByText("Passed on a retry");
  await screen.findByText("Attempt 2");
  await user.click(await button("Open report"));
  await screen.findByText(/The report cannot be opened/);
  await user.click(await button("Close"));
  await user.click(nav("Runs"));
  await user.click(await button("a and 1 more"));
  await screen.findByText("Passed on attempt 2");
});

it("runs only the tests that failed, where they failed", async () => {
  const one = (name: string, text: string) =>
    `name: ${name}\nsteps:\n  - goto: /\n  - click: { text: ${text} }\n`;
  const path = await shop({
    "tests/a.probe.yaml": one("a", "good"),
    "tests/b.probe.yaml": one("b", "bad"),
    "tests/c.probe.yaml": one("c", "worse"),
  });
  const broken = new Set(["bad", "worse"]);
  const opened: (string | undefined)[] = [];
  const driver = fakeDriver(async (step) => {
    if (!("click" in step) || !("text" in step.click)) return;
    if (broken.has(step.click.text)) throw new Error("พัง");
  });
  const { user } = await openApp({
    projects: [path],
    driver: {
      open: (options) => {
        opened.push(options.baseUrl);
        return driver.open(options);
      },
    },
  });
  await screen.findByRole("table");
  expect(screen.queryByRole("button", { name: /^รันที่พัง/ })).toBeNull();
  await pick(user, "Environment", "staging");
  await user.click(await button("รันทั้งหมด"));
  await screen.findByText("พัง 2 เทสต์");
  await user.click(nav("เทสต์ทั้งหมด"));
  await pick(user, "Environment", "dev");
  await user.click(nav("ผลการรัน"));
  await user.click(await button("ดูการรันปัจจุบัน"));
  opened.length = 0;
  broken.delete("bad");
  await user.click(await button("รันที่พัง (2)"));
  await screen.findByText("พัง 1 เทสต์");
  expect(opened).toEqual(Array(2).fill("https://staging.example.com"));
  await user.click(nav("เทสต์ทั้งหมด"));
  opened.length = 0;
  broken.clear();
  await user.click(await button("รันที่พัง (1)"));
  await screen.findByText("ผ่านทั้งหมด");
  expect(opened).toEqual(["https://shop.example.com"]);
  expect(screen.queryByRole("button", { name: /^รันที่พัง/ })).toBeNull();
});

it("asks before running shell commands", async () => {
  const shell = "name: สั่งงาน\nsteps:\n  - shell: { run: echo hi }\n";
  const path = await shop({ "tests/shell.probe.yaml": shell });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("รันทั้งหมด"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("tests/shell.probe.yaml");
  await user.click(await button("ยกเลิก"));
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(await button("สั่งงาน"));
  await user.click(await button("รันเทสต์นี้"));
  await user.click(await button("อ่านแล้ว รันเลย"));
  await screen.findByText("ผ่านทั้งหมด");
});

it("downloads a missing browser, then runs", async () => {
  const downloads = [
    Promise.withResolvers<boolean>(),
    Promise.withResolvers<boolean>(),
  ];
  let installed = false;
  let asked = 0;
  const { user } = await openApp({
    projects: [await shop()],
    isBrowserInstalled: () => installed,
    downloadBrowser: (_browser, { onProgress }) => {
      asked += 1;
      onProgress({ file: 1, percent: 40, megabytes: 150 });
      return (downloads[asked - 1] as (typeof downloads)[0]).promise;
    },
  });
  await user.click(await button("รันทั้งหมด"));
  await screen.findByText("ยังไม่มี Chromium ในเครื่องนี้");
  await user.click(await button("ดาวน์โหลด Chromium"));
  await screen.findByRole("progressbar", { name: "กำลังดาวน์โหลด Chromium" });
  await screen.findByText("ไฟล์ที่ 1 · 40% ของ 150 MB");
  downloads[0]?.resolve(false);
  await screen.findByText(/ดาวน์โหลดไม่สำเร็จ/);
  await user.click(await button("ดาวน์โหลด Chromium"));
  installed = true;
  downloads[1]?.resolve(true);
  await screen.findByText("ผ่านทั้งหมด");
});

it("offers Chromium when this computer has neither Chrome nor Edge", async () => {
  let installed = false;
  const { user } = await openApp({
    projects: [await shop()],
    driver: {
      ...fakeDriver(),
      defaultBrowser: () => (installed ? "chromium" : "chrome"),
    },
    isBrowserInstalled: (browser) => installed && browser === "chromium",
    downloadBrowser: async () => {
      installed = true;
      return true;
    },
  });
  await user.click(await button("รันทั้งหมด"));
  const dialog = await screen.findByRole("dialog", {
    name: "ยังไม่มี Google Chrome ในเครื่องนี้",
  });
  expect(dialog.textContent).toContain("ไม่พบทั้ง Chrome และ Edge");
  await user.click(await button("ดาวน์โหลด Chromium"));
  await screen.findByText("ผ่านทั้งหมด");
});

it("sends a test that names Edge to Settings when Edge is missing", async () => {
  const path = await shop({
    "tests/edge.probe.yaml":
      "name: เปิดใน Edge\nbrowsers: [msedge]\nsteps:\n  - goto: /\n",
  });
  const { user } = await openApp({
    projects: [path],
    isBrowserInstalled: (browser) => browser !== "msedge",
  });
  await user.click(await button("รันทั้งหมด"));
  await screen.findByRole("dialog", {
    name: "ยังไม่มี Microsoft Edge ในเครื่องนี้",
  });
  await user.click(await button("ไปหน้าตั้งค่า"));
  await screen.findByRole("heading", { name: "เบราว์เซอร์ในเครื่อง" });
});

it("stops the download when the question is closed", async () => {
  let stopped = false;
  const { user } = await openApp({
    projects: [await shop()],
    isBrowserInstalled: () => false,
    downloadBrowser: async (_browser, { signal }) => {
      await new Promise((stop) => signal.addEventListener("abort", stop));
      stopped = true;
      return false;
    },
  });
  await user.click(await button("รันทั้งหมด"));
  await user.click(await button("ดาวน์โหลด Chromium"));
  await screen.findByText("กำลังเริ่มดาวน์โหลด");
  await user.click(await button("ยกเลิก"));
  await waitFor(() => expect(stopped).toBe(true));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("says that it is finishing when every step has a result", async () => {
  const gate = Promise.withResolvers<void>();
  const { open } = fakeDriver();
  const { user } = await openApp({
    projects: [await shop()],
    driver: {
      open: async (options) => ({
        ...(await open(options)),
        close: () => gate.promise,
      }),
    },
  });
  await user.click(await button("รันทั้งหมด"));
  await screen.findByText("กำลังปิด browser และเขียนผล");
  gate.resolve();
  await screen.findByText("ผ่านทั้งหมด");
});

it("says why a run cannot start", async () => {
  const path = await shop({
    "tests/bad.probe.yaml": "name: bad\nsteps:\n  - clik: x\n",
  });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("รันทั้งหมด"));
  const dialog = await screen.findByRole("dialog", { name: "ทำไม่สำเร็จ" });
  expect(dialog.textContent).toContain(join("tests", "bad.probe.yaml"));
  expect(dialog.textContent).toContain("บรรทัด 3");
  await user.click(await button("ปิด"));
  await user.click(nav("ภาพรวม"));
  await screen.findByRole("list", { name: "ควรดูก่อน" });
});

it("starts the engine again, and says so when it cannot", async () => {
  const path = await shop();
  const { user, servers } = await openApp({
    projects: [path],
    platform: { connectEngine: () => Promise.reject(new Error("no engine")) },
  });
  await screen.findByRole("heading", { name: "เปิด engine ไม่ได้" });
  await user.click(await button("ลองใหม่"));
  await waitFor(() => expect(screen.getByText("engine ไม่ทำงาน")).toBeTruthy());
  expect(servers).toEqual([]);
});

it("marks the run as broken when the engine is lost", async () => {
  const { user, servers } = await openApp({
    projects: [await shop()],
    driver: fakeDriver(() => new Promise(() => {})),
  });
  await user.click(await button("รันทั้งหมด"));
  await screen.findByText("กำลังรัน");
  await servers[0]?.close();
  await screen.findByRole("heading", { name: "เปิด engine ไม่ได้" });
  await user.click(await button("ลองใหม่"));
  await screen.findByText("รันไม่จบ");
  expect(servers).toHaveLength(2);
});

it("runs one suite, shows the page, and stops at once", async () => {
  const slow = "steps:\n  - goto: /\n  - wait: 5m\n  - goto: /next\n";
  const path = await shop({
    "tests/cart/a.probe.yaml": `name: ช้าหนึ่ง\n${slow}`,
    "tests/cart/b.probe.yaml": `name: ช้าสอง\n${slow}`,
  });
  const { user } = await openApp({
    projects: [path],
    driver: {
      open: async () => ({
        execute: (step) =>
          "wait" in step ? new Promise(() => {}) : Promise.resolve(),
        screenshot: async () => Buffer.from("picture"),
        close: async () => {},
      }),
    },
  });
  await user.click(await button("รันชุด cart"));
  const picture = await screen.findByRole("img", { name: "หน้าจอของ ช้าหนึ่ง" });
  expect(picture.getAttribute("src")).toBe(
    `data:image/png;base64,${Buffer.from("picture").toString("base64")}`,
  );
  await screen.findByText("1 / 6 step ผ่าน · 0 / 2 เทสต์");
  await user.click(await button("หยุดรัน"));
  await screen.findByText("หยุดก่อนจบ", { selector: "strong" });
  expect(
    screen.getByText("1 / 6 step ผ่าน · ข้าม 2 step · 1 / 2 เทสต์"),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "หยุดรัน" })).toBeNull();
  await screen.findByText("หยุด run ก่อนจบ");
  await user.click(nav("ผลการรัน"));
  await screen.findByRole("cell", { name: "หยุดก่อนจบ" });
  await button("ช้าหนึ่ง");
});
