// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseTest } from "@probevia/core";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { button, nav, openApp, shop } from "./open-app.js";
import { picked, search, watchedDriver } from "./watched-driver.js";

const file = "tests/buy.probe.yaml";
const text = `name: ซื้อของ
steps:
  - goto: /
  - goto: /off
    enabled: false
  - click: { role: button, name: ซื้อ, fallback: [{ text: ซื้อเลย }, { css: "#buy" }] }
  - expect: { css: h1, text: สำเร็จ }
afterEach:
  - goto: /out
`;

async function openTest(
  content = text,
  tryLocator?: Parameters<typeof watchedDriver>[0],
) {
  const watched = watchedDriver(tryLocator);
  const path = await shop({ [file]: content });
  const app = await openApp({ projects: [path], driver: watched.driver });
  await app.user.click(await button("เปิด ซื้อของ"));
  await button("ชี้ element");
  const save = async () => {
    await app.user.click(await button("บันทึก"));
    await screen.findByRole("button", { name: "บันทึกแล้ว" });
    return parseTest(file, await readFile(join(path, file), "utf8")).test;
  };
  const select = (name: string) =>
    app.user.click(screen.getByRole("button", { name }));
  return { ...app, ...watched, save, select };
}

const pointing = () => screen.findByRole("region", { name: /โหมดชี้/ });

it("adds a step for the element after the selected step", async () => {
  const { user, events, executed, modes, save, select } = await openTest();
  await select("คลิกปุ่ม ซื้อ");
  await user.click(await button("ชี้ element"));
  await pointing();
  expect(executed).toMatchObject([{ goto: "/" }, { click: { name: "ซื้อ" } }]);
  await user.click(await button("ยกเลิก"));
  await screen.findByText("Browser เปิดอยู่ ใช้เว็บได้ตามปกติ");
  expect(modes.at(-1)).toBe("off");
  await user.click(await button("ชี้อีกครั้ง"));
  await pointing();
  act(() => events().picked(picked()));
  await user.click(await button("คลิกปุ่มนี้"));
  await user.click(await button("ปิด browser"));
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: /Browser สำหรับ/ })).toBeNull(),
  );
  const { steps } = await save();
  expect(steps).toHaveLength(5);
  expect(steps[3]).toMatchObject({
    click: { name: "ค้นหา" },
    thumbnail: expect.stringContaining(".probevia/thumbs/"),
  });
});

it("plays the whole test before pointing when no step was picked", async () => {
  const { user, events, executed, save } = await openTest();
  await user.click(await button("ชี้ element"));
  await pointing();
  expect(executed).toMatchObject([
    { goto: "/" },
    { click: { name: "ซื้อ" } },
    { expect: { css: "h1" } },
  ]);
  act(() => events().picked(picked()));
  await user.click(await button("คลิกปุ่มนี้"));
  const { steps, afterEach } = await save();
  expect(steps).toHaveLength(5);
  expect(steps[4]).toMatchObject({ click: { name: "ค้นหา" } });
  expect(afterEach).toHaveLength(1);
});

it("points again for a step that has the wrong element", async () => {
  const { user, events, executed, opened, save, select } = await openTest();
  await select("คลิกปุ่ม ซื้อ");
  await user.click(await button("ชี้ใหม่"));
  await pointing();
  expect(executed).toEqual([{ goto: "/" }]);
  act(() => events().picked(picked()));
  await user.click(await button("ใช้กับ step 3 แทนของเดิม"));
  await screen.findByRole("img", { name: "ภาพของ element" });
  await select("ตรวจว่า element h1 มีข้อความตรงกับ สำเร็จ");
  await user.click(await button("ชี้ใหม่"));
  await pointing();
  expect(opened).toHaveLength(1);
  act(() => events().picked(picked({ locators: [{ text: "เสร็จ" }] })));
  await screen.findByText(/ตรวจข้อความไม่ได้/);
  expect(screen.queryByRole("button", { name: /แทนของเดิม/ })).toBeNull();
  await user.click(await button("ชี้ใหม่"));
  await pointing();
  act(() => events().picked(picked({ picture: undefined })));
  await user.click(await button("ใช้กับ step 4 แทนของเดิม"));
  events().closed();
  await screen.findByText("browser ปิดแล้ว");
  await user.click(await button("ปิดแผงนี้"));
  const { steps } = await save();
  expect(steps[2]).toMatchObject({ click: { name: "ค้นหา" } });
  expect(steps[3]).toEqual({
    expect: {
      role: "button",
      name: "ค้นหา",
      fallback: [{ css: "form > button" }],
      text: "สำเร็จ",
    },
  });
});

it("records more steps at the end of a test", async () => {
  const { user, events, executed, save } = await openTest();
  await user.click(await button("อัดต่อท้าย"));
  await screen.findByRole("heading", { name: "อัดต่อใน ซื้อของ" });
  await screen.findByText("กำลังอัด");
  expect(executed).toHaveLength(3);
  act(() => events().action({ type: "click", element: search }));
  await screen.findByText("1 step");
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("เปิด ซื้อของ"));
  const point = await screen.findByRole<HTMLButtonElement>("button", {
    name: "ชี้ element",
  });
  expect(point.disabled).toBe(true);
  await user.click(nav("อัดเทสต์"));
  await user.click(await button("หยุดและแก้ step"));
  await screen.findByText("ยังไม่บันทึก");
  const { steps, afterEach } = await save();
  expect(steps).toHaveLength(5);
  expect(steps[4]).toMatchObject({ click: { name: "ค้นหา" } });
  expect(afterEach).toHaveLength(1);
  await button("ชี้ element");
});

it("reorders, deletes and tries the ways to find an element", async () => {
  const { user, save, select } = await openTest(text, (locator) => ({
    count: "css" in locator ? 1 : 0,
    better: [],
  }));
  await select("คลิกปุ่ม ซื้อ");
  const ways = () =>
    within(screen.getByRole("list", { name: "วิธีหา element (สำรองอัตโนมัติ)" }))
      .getAllByRole("listitem")
      .map(({ textContent }) => textContent);
  expect(ways()).toEqual([
    'หลักrole=button name="ซื้อ"',
    'สำรองtext="ซื้อเลย"',
    "สำรองcss=#buy",
  ]);
  expect(screen.queryByRole("button", { name: "ลองหาใน browser" })).toBeNull();
  await user.click(await button("ชี้ใหม่"));
  await pointing();
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ลองหาใน browser"));
  await waitFor(() => expect(ways()[2]).toBe("สำรองcss=#buyเจอ 1"));
  await user.click(await button("เลื่อนวิธีที่ 3 ขึ้น"));
  await user.click(await button("เลื่อนวิธีที่ 1 ลง"));
  await user.click(await button("ลบวิธีที่ 3"));
  const { steps } = await save();
  expect(steps[2]).toEqual({
    click: {
      css: "#buy",
      fallback: [{ role: "button", name: "ซื้อ" }],
    },
  });
});

it("keeps a text check away from ways that search by text", async () => {
  const { select } = await openTest(`name: ซื้อของ
steps:
  - expect: { css: h1, fallback: [{ text: สำเร็จ }], text: สำเร็จ }
`);
  await select("ตรวจว่า element h1 มีข้อความตรงกับ สำเร็จ");
  for (const name of ["เลื่อนวิธีที่ 2 ขึ้น", "เลื่อนวิธีที่ 1 ลง", "ลบวิธีที่ 1"]) {
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name }).disabled,
    ).toBe(true);
  }
  await button("ลบวิธีที่ 2");
});

it("points at the element a screenshot step takes", async () => {
  const { user, events, save } = await openTest(`name: ซื้อของ
steps:
  - screenshot: { name: ตะกร้า, area: element, element: { css: main } }
`);
  await user.click(await button("ชี้ใหม่"));
  await pointing();
  act(() => events().picked(picked()));
  await user.click(await button("ใช้กับ step 1 แทนของเดิม"));
  const { steps } = await save();
  expect(steps[0]).toMatchObject({
    screenshot: { name: "ตะกร้า", element: { role: "button", name: "ค้นหา" } },
  });
});
