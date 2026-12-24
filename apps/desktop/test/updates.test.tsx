// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Downloaded, NewVersion } from "../src/app/platform.js";
import { newThings } from "../src/features/updates/new-things.js";
import { button, fakeDriver, nav, openApp, shop } from "./open-app.js";

const notes = [
  "# Probevia 0.2.0",
  "",
  "- เปลี่ยน**ชื่อเทสต์**ได้ใน[แอป](https://example.com)",
  "",
  "| ไฟล์ | 1 MB |",
  "",
  "## English",
  "",
  "- Rename a test with `one` button",
].join("\n");
const found: NewVersion = { version: "0.2.0", notes };
const installed = async () => ({ version: "0.1.0", canUpdate: true });

it("shows what is new in the language of the app", () => {
  expect(newThings(notes, "th")).toEqual(["เปลี่ยนชื่อเทสต์ได้ในแอป"]);
  expect(newThings(notes, "en")).toEqual(["Rename a test with one button"]);
  expect(newThings("- same\r\n- for all", "en")).toEqual(["same", "for all"]);
  expect(newThings("", "th")).toEqual([]);
});

it("finds a new version when it opens and installs it when asked", async () => {
  let report: ((progress: Downloaded) => void) | undefined;
  let fail: ((error: Error) => void) | undefined;
  const installUpdate = vi.fn((onProgress: typeof report) => {
    report = onProgress;
    return new Promise<void>((_, reject) => {
      fail = reject;
    });
  });
  const { user } = await openApp({
    platform: {
      appVersion: installed,
      findUpdate: async () => found,
      installUpdate,
    },
  });
  await user.click(await button("อัปเดตเป็น 0.2.0"));
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/ตอนนี้ใช้เวอร์ชัน 0\.1\.0/);
  within(dialog).getByText("เปลี่ยนชื่อเทสต์ได้ในแอป");
  expect(installUpdate).not.toHaveBeenCalled();

  await user.click(await button("อัปเดตและเปิดใหม่"));
  await screen.findByText("ดาวน์โหลดแล้ว 0%");
  report?.({ received: 5, total: null });
  report?.({ received: 50, total: 200 });
  await screen.findByText("ดาวน์โหลดแล้ว 25%");
  await user.keyboard("{Escape}");
  screen.getByRole("dialog");
  report?.({ received: 200, total: 200 });
  await screen.findByText("กำลังติดตั้ง");

  fail?.(new Error("signature"));
  await screen.findByText(/อัปเดตไม่สำเร็จ/);
  await user.click(await button("อัปเดตและเปิดใหม่"));
  expect(installUpdate).toHaveBeenCalledTimes(2);
  fail?.(new Error("signature"));
  await user.click(await button("ไว้ทีหลัง"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  ["Win32", /ถ้า Windows ถามสิทธิ์/],
  ["MacIntel", /ถ้า macOS ถามรหัสผ่าน/],
])("says how the update goes on %s", async (name, text) => {
  const platform = vi.spyOn(navigator, "platform", "get").mockReturnValue(name);
  const { user } = await openApp({
    platform: { appVersion: installed, findUpdate: async () => found },
  });
  await user.click(await button("อัปเดตเป็น 0.2.0"));
  await screen.findByText(text);
  platform.mockRestore();
});

it("checks for a new version from the settings", async () => {
  const answers: (() => Promise<NewVersion | null>)[] = [
    () => Promise.reject(new Error("offline")),
    async () => null,
  ];
  const findUpdate = vi.fn(() => answers.shift()?.() ?? Promise.resolve(found));
  const { user, calls } = await openApp({
    saved: { checkForUpdates: false },
    platform: { appVersion: installed, findUpdate },
  });
  await user.click(nav("ตั้งค่า"));
  await screen.findByText("Probevia 0.1.0");
  expect(findUpdate).not.toHaveBeenCalled();
  await user.click(await button("ตรวจหาเวอร์ชันใหม่"));
  await screen.findByText(/ตรวจหาเวอร์ชันใหม่ไม่ได้/);
  await user.click(await button("ตรวจหาเวอร์ชันใหม่"));
  await screen.findByText("ใช้เวอร์ชันล่าสุดอยู่แล้ว");
  await user.click(await button("ตรวจหาเวอร์ชันใหม่"));
  const card = screen.getByRole("region", { name: "เวอร์ชันและการอัปเดต" });
  await within(card).findByRole("button", { name: "อัปเดตเป็น 0.2.0" });

  await user.click(screen.getByLabelText("ตรวจหาเวอร์ชันใหม่ให้อัตโนมัติ"));
  await waitFor(() =>
    expect(calls.saved).toMatchObject({ checkForUpdates: true }),
  );
  await waitFor(() => expect(findUpdate).toHaveBeenCalledTimes(4));
});

it("says why an app that was not installed properly cannot update", async () => {
  const findUpdate = vi.fn(async () => found);
  const { user } = await openApp({ platform: { findUpdate } });
  await user.click(nav("ตั้งค่า"));
  await screen.findByText(/เมื่อติดตั้งด้วยไฟล์ \.msi/);
  expect(screen.queryByText("ตรวจหาเวอร์ชันใหม่")).toBeNull();
  expect(findUpdate).not.toHaveBeenCalled();
});

it("waits for the run, and warns about steps that are not saved", async () => {
  let finish = () => {};
  const running = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const path = await shop();
  const { user } = await openApp({
    projects: [path],
    driver: fakeDriver(() => running),
    platform: { appVersion: installed, findUpdate: async () => found },
  });
  await user.click(await button("เปิดหน้าแรก"));
  await user.click(await button("ลบ step 1"));
  await user.click(await button("อัปเดตเป็น 0.2.0"));
  await screen.findByText(/ที่ยังไม่บันทึกใน 1 ไฟล์/);
  await user.click(await button("ไว้ทีหลัง"));

  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("รัน เปิดหน้าแรก"));
  await screen.findByRole("button", { name: "หยุดรัน" });
  await user.click(await button("อัปเดตเป็น 0.2.0"));
  await screen.findByText(/รอให้การรันหรือการอัดเสร็จ/);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "อัปเดตและเปิดใหม่" })
      .disabled,
  ).toBe(true);
  finish();
  await button("อัปเดตและเปิดใหม่");
});
