// @vitest-environment jsdom
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FoundElement, PickedElement } from "@probevia/core";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { button, nav, openApp, shop } from "./open-app.js";
import { picked, picture, search, watchedDriver } from "./watched-driver.js";

async function openRecorder(
  options: Parameters<typeof openApp>[0] = {},
  tryLocator?: Parameters<typeof watchedDriver>[0],
) {
  const watched = watchedDriver(tryLocator);
  const path = await shop();
  const app = await openApp({
    projects: [path],
    driver: watched.driver,
    ...options,
  });
  await app.user.click(nav(options.language === "en" ? "Recorder" : "อัดเทสต์"));
  return { ...app, ...watched, path };
}

const recordedSteps = () =>
  within(screen.getByRole("list", { name: "Step ที่อัดได้" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

it("says that it is saving while the browser closes", async () => {
  const gate = Promise.withResolvers<void>();
  const { driver } = watchedDriver();
  const { user } = await openRecorder({
    driver: {
      ...driver,
      watch: async (options) => ({
        ...(await driver.watch(options)),
        close: () => gate.promise,
      }),
    },
  });
  await user.type(await screen.findByLabelText("ชื่อเทสต์"), "ค้นหาสินค้า");
  await user.click(await button("เริ่ม record"));
  await screen.findByText("กำลังอัด");
  await user.click(await button("หยุดและแก้ step"));
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "พัก" }).disabled,
    ).toBe(true),
  );
  expect(screen.getByRole("status").textContent).toBe("กำลังบันทึก step ที่อัดไว้");
  gate.resolve();
  await screen.findByRole("heading", { name: "ค้นหาสินค้า" });
});

it("records a search, shows each step, and saves it as a test", async () => {
  const { user, events, opened, path } = await openRecorder();
  await user.type(await screen.findByLabelText("ชื่อเทสต์"), "ค้นหาสินค้า");
  await user.click(await button("เริ่ม record"));
  await screen.findByText("กำลังอัด");
  expect(opened[0]).toMatchObject({
    headed: true,
    baseUrl: "https://shop.example.com",
    labels: { button: "ปุ่ม" },
  });
  const field: FoundElement = {
    kind: "field",
    name: "คำค้น",
    locators: [{ label: "คำค้น" }],
  };
  for (const text of ["ห", "หู", "หูฟัง"]) {
    events().action({
      type: "type",
      element: field,
      field: "1",
      text,
      password: false,
    });
  }
  events().action({ type: "click", element: search });
  await screen.findByText("3 step");
  expect(recordedSteps()).toEqual([
    expect.stringContaining("เปิดหน้า /"),
    expect.stringContaining("พิมพ์ หูฟัง ในช่อง คำค้น"),
    expect.stringContaining("คลิกปุ่ม ค้นหา"),
  ]);
  const image = await screen.findByRole<HTMLImageElement>("img", {
    name: "ภาพของ element ใน step 3",
  });
  expect(image.src).toBe(`data:image/png;base64,${picture.toString("base64")}`);

  await user.click(await button("ถ่ายภาพหน้าจอ"));
  await screen.findByText("4 step");
  await user.click(await button("ลบ step 1"));
  await screen.findByText("3 step");
  await user.click(await button("หยุดและแก้ step"));
  await screen.findByRole("heading", { name: "ค้นหาสินค้า" });
  await screen.findByText("ภาพที่ 1");
  const files = await readdir(join(path, "tests"));
  const file = files.find((name) => name.includes("ค้นหาสินค้า")) ?? "";
  const yaml = await readFile(join(path, "tests", file), "utf8");
  expect(yaml).toContain("fallback:");
  expect(yaml).toContain("thumbnail: .probevia/thumbs/");
  await user.click(nav("อัดเทสต์"));
  await button("เริ่ม record");
});

it("pauses, goes on, and says what it could not record", async () => {
  const { user, events, modes } = await openRecorder();
  await user.click(await button("เริ่ม record"));
  await user.click(await button("พัก"));
  await screen.findByText("พักอยู่");
  expect(modes.at(-1)).toBe("off");
  expect(screen.getByRole("timer").textContent).toMatch(/^00:0\d$/);
  await user.click(await button("อัดต่อ"));
  await screen.findByText("กำลังอัด");
  events().problem("newTab");
  events().action({
    type: "type",
    element: search,
    field: "1",
    text: "",
    password: true,
  });
  await screen.findByText(/Probevia ไม่ได้อัดสิ่งที่ทำในแท็บนั้น/);
  await screen.findByText(/ใส่ค่า QA_PASSWORD ก่อนรัน/);
  await user.click(await button("ใส่ค่า QA_PASSWORD"));
  await user.type(
    await screen.findByLabelText("ค่าของ QA_PASSWORD"),
    "very-secret{Enter}",
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  events().closed();
  await screen.findByText("browser ปิดแล้ว");
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "พัก" }).disabled,
    ).toBe(true),
  );
  await user.click(await button("ทิ้ง"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ทิ้ง"));
  await screen.findByText(/step ที่อัดไว้ 2 step จะหายไป/);
  await user.click(await button("ทิ้งเลย"));
  await button("เริ่ม record");
});

it("counts the time while it records", async () => {
  const { user } = await openRecorder();
  await user.click(await button("เริ่ม record"));
  const timer = await screen.findByRole("timer");
  await waitFor(() => expect(timer.textContent).toBe("00:01"));
});

it("adds a check for an element the user points at", async () => {
  const { user, events, modes } = await openRecorder();
  await user.click(await button("เริ่ม record"));
  await user.click(await button("เพิ่มการตรวจผล"));
  const pointing = await screen.findByRole("region", {
    name: "Inspector · โหมดชี้",
  });
  within(pointing).getByText("ยังไม่ได้ชี้อะไร");
  events().pointed({ kind: "button", name: "ค้นหา" });
  await within(pointing).findByText("ปุ่ม · ค้นหา");
  await user.click(await button("ยกเลิก"));
  await waitFor(() => expect(modes.at(-1)).toBe("record"));

  const pickAgain = async (element: PickedElement) => {
    await user.click(await button("เพิ่มการตรวจผล"));
    await screen.findByText("กำลังชี้ element");
    act(() => events().picked(element));
    await screen.findByText("เจอ 1 ตัวในหน้านี้ ใช้ได้");
  };
  await pickAgain(picked());
  const panel = screen.getByRole("region", { name: "ปุ่ม · ค้นหา" });
  within(panel).getByText('role=button name="ค้นหา"');
  expect(within(panel).getByText("ประเภท").nextSibling?.textContent).toBe("ปุ่ม");
  await user.click(await button("ตรวจว่ามองเห็นปุ่มนี้"));
  await screen.findByText("2 step");
  await pickAgain(picked());
  await user.click(await button("คลิกปุ่มนี้"));
  await screen.findByText("3 step");
  await pickAgain(picked());
  const expected = screen.getByLabelText<HTMLInputElement>("ข้อความที่ต้องเป็น");
  expect(expected.value).toBe("ค้นหา");
  await user.type(expected, "เลย");
  await user.click(await button("ตรวจข้อความ"));
  await screen.findByText("4 step");
  await pickAgain(picked({ kind: "field", text: "", value: "หมวก" }));
  await user.click(await button("ตรวจค่าในช่อง"));
  await screen.findByText("5 step");
  expect(recordedSteps().slice(1)).toEqual([
    expect.stringContaining("ตรวจว่าเห็นปุ่ม ค้นหา"),
    expect.stringContaining("คลิกปุ่ม ค้นหา"),
    expect.stringContaining("ตรวจว่าปุ่ม ค้นหา มีข้อความตรงกับ ค้นหาเลย"),
    expect.stringContaining("ตรวจว่าปุ่ม ค้นหา มีค่า หมวก"),
  ]);
});

it("offers a more specific locator and tries what the user writes", async () => {
  const { user, events } = await openRecorder({}, (locator) => {
    if ("testId" in locator) return { count: 0, better: [] };
    return "css" in locator
      ? { count: 1, better: [] }
      : { count: 3, better: [{ css: "#buy" }] };
  });
  await user.click(await button("เริ่ม record"));
  await user.click(await button("เพิ่มการตรวจผล"));
  await screen.findByText("กำลังชี้ element");
  act(() =>
    events().picked(
      picked({
        locators: [{ text: "ซื้อ", frame: "iframe" }],
        kind: "text",
        name: "",
      }),
    ),
  );
  await screen.findByText("เจอ 3 ตัว ควรเลือกตัวที่เจาะจงกว่า");
  screen.getByText(/ตรวจข้อความไม่ได้/);
  await user.click(await button("ใช้ css=#buy"));
  await screen.findByText("เจอ 1 ตัวในหน้านี้ ใช้ได้");
  await button('ใช้ text="ซื้อ"');
  await user.click(await button("แก้วิธีหา"));
  await user.click(screen.getByRole("combobox", { name: "หาด้วย" }));
  await user.click(await screen.findByRole("option", { name: "test id" }));
  const value = screen.getByLabelText("ค่าที่ใช้หา");
  await user.clear(value);
  await user.type(value, "buy{Enter}");
  await screen.findByText("หาไม่เจอในหน้านี้");
  await user.click(screen.getByRole("combobox", { name: "หาด้วย" }));
  await user.click(await screen.findByRole("option", { name: "role" }));
  await user.clear(screen.getByLabelText("ค่าที่ใช้หา"));
  await user.type(screen.getByLabelText("ค่าที่ใช้หา"), "button");
  await user.type(screen.getByLabelText("ชื่อของ role"), "ซื้อ{Enter}");
  await screen.findByText('role=button name="ซื้อ"');
  await user.click(await button("คลิกข้อความนี้"));
  await screen.findByText("2 step");
});

it("starts at an address the user types, in English too", async () => {
  const { user, executed, opened } = await openRecorder({ language: "en" });
  const url = await screen.findByLabelText<HTMLInputElement>("URL to start at");
  await waitFor(() => expect(url.value).toBe("https://shop.example.com"));
  await user.clear(url);
  await user.type(url, "ftp://x");
  await screen.findByText(/Enter a web address/);
  await user.clear(url);
  await user.type(url, "other.example.com/a");
  await user.click(await button("Start recording"));
  await screen.findByText("Recording");
  await screen.findByText("1 step");
  expect(executed).toEqual([{ goto: "https://other.example.com/a" }]);
  expect(opened[0]?.labels.button).toBe("button");
  screen.getByRole("heading", { name: /^Recording Recorded / });
});

it("asks for the browser first, and tells why it could not open", async () => {
  let installed = false;
  const watched = watchedDriver();
  const { user, servers } = await openRecorder({
    isBrowserInstalled: () => installed,
    downloadBrowser: async () => {
      installed = true;
      return true;
    },
    driver: {
      ...watched.driver,
      watch: vi
        .fn(watched.driver.watch)
        .mockRejectedValueOnce(new Error("no screen")),
    },
  });
  await user.click(await button("เริ่ม record"));
  await user.click(await button("ดาวน์โหลด Chromium"));
  await screen.findByText(/no screen/);
  await user.click(await button("ปิด"));
  await user.click(await button("เริ่ม record"));
  await screen.findByText("กำลังอัด");
  await servers[0]?.close();
  await waitFor(() => expect(screen.queryByText("กำลังอัด")).toBeNull());
});
