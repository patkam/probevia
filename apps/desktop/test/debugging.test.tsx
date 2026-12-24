// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseTest } from "@probevia/core";
import type { Step } from "@probevia/schema";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { changesSince, placedSteps } from "../src/app/debug-model.js";
import { button, nav, openApp, shop } from "./open-app.js";
import { picked, watchedDriver } from "./watched-driver.js";

const file = "tests/buy.probe.yaml";
const text = `name: ซื้อของ
steps:
  - goto: /
  - goto: /off
    enabled: false
  - click: { role: button, name: ซื้อ }
  - use: pay
  - expect: { css: h1, text: สำเร็จ }
`;
const flow = `name: จ่ายเงิน
steps:
  - click: { text: จ่าย }
`;

async function openTest(
  content = text,
  execute: (step: Step) => Promise<void> = async () => {},
) {
  const watched = watchedDriver();
  const { driver, executed } = watched;
  const path = await shop({
    [file]: content,
    "flows/pay.flow.yaml": flow,
    "tests/other.probe.yaml": "name: อื่น\nsteps:\n  - goto: /\n",
  });
  const app = await openApp({
    projects: [path],
    driver: {
      ...driver,
      watch: async (options) => ({
        ...(await driver.watch(options)),
        execute: async (step) => {
          executed.push(step);
          await execute(step);
        },
      }),
    },
  });
  await app.user.click(await button("เปิด ซื้อของ"));
  const press = async (name: string | RegExp) =>
    app.user.click(await button(name));
  return { ...app, ...watched, path, press };
}

const status = (text: string) =>
  within(panel()).findByText(text, undefined, { timeout: 5000 });
const panel = () => screen.getByRole("region", { name: "รันทีละ step" });
const started = () => screen.findByRole("region", { name: "รันทีละ step" });
const current = () =>
  screen
    .getAllByRole("listitem")
    .find((row) => row.getAttribute("aria-current") === "step");

it("stops before every step and leaves the browser open", async () => {
  const { user, executed, press } = await openTest();
  await press("รันทีละ step");
  await started();
  await status("หยุดก่อน step 1");
  expect(executed).toEqual([]);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "รันเทสต์นี้" }).disabled,
  ).toBe(true);
  await press("ทำ step ถัดไป");
  await status("หยุดก่อน step 3");
  expect(executed).toEqual([{ goto: "/" }]);
  expect(current()?.textContent).toContain("ซื้อ");
  await press("ทำ step ถัดไป");
  await status("หยุดก่อน step 4");
  await within(panel()).findByText(/อยู่ในขั้นตอนใช้ซ้ำ จ่ายเงิน/);
  await user.click(nav("ตั้งค่า"));
  await press(`กำลังรันทีละ step: ${file}`);
  await started();
  await press("รันต่อจนจบ");
  await status("ทำครบทุก step แล้ว browser ยังเปิดอยู่");
  expect(executed).toHaveLength(4);
  expect(
    within(screen.getByRole("list", { name: "ขั้นตอนของเทสต์" })).getAllByRole(
      "img",
      { name: "ผ่านแล้ว" },
    ),
  ).toHaveLength(4);
  await press("ปิด browser");
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "รันทีละ step" })).toBeNull(),
  );
  await button("รันเทสต์นี้");
});

it("goes on to the next breakpoint", async () => {
  const { executed, press } = await openTest();
  await press("จุดหยุดที่ step 3");
  await press("รันทีละ step");
  await started();
  await status("หยุดก่อน step 1");
  await press("รันต่อถึงจุดหยุด");
  await status("หยุดก่อน step 3");
  await button("รันต่อจนจบ");
  await press("จุดหยุดที่ step 5");
  await press("รันต่อถึงจุดหยุด");
  await status("หยุดก่อน step 5");
  expect(executed).toHaveLength(3);
  await press("จุดหยุดที่ step 5");
  await press("หยุด");
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "รันทีละ step" })).toBeNull(),
  );
  expect(executed).toHaveLength(3);
  expect(
    screen
      .getByRole("button", { name: "จุดหยุดที่ step 5" })
      .getAttribute("aria-pressed"),
  ).toBe("false");
});

it("uses the new value of a step without starting again", async () => {
  const { user, executed, path, press } = await openTest(text, async (step) => {
    if ("click" in step && "name" in step.click && step.click.name === "ซื้อ")
      throw new Error("หา element ไม่เจอ");
  });
  await press("รันทีละ step");
  await started();
  await status("หยุดก่อน step 1");
  await press("รันต่อจนจบ");
  await within(panel()).findByText("step นี้พัง");
  await status("หยุดก่อน step 3");
  const name = await screen.findByRole("textbox", { name: "ชื่อที่เห็น" });
  await user.clear(name);
  await user.type(name, "สั่งซื้อ");
  await press("ลอง step นี้อีกครั้ง");
  await status("หยุดก่อน step 4");
  expect(executed.at(-1)).toMatchObject({ click: { name: "สั่งซื้อ" } });
  await screen.findByText("ยังไม่บันทึก");
  expect(await readFile(join(path, file), "utf8")).toBe(text);
  await user.click(screen.getByRole("checkbox", { name: "ใช้งาน step 4" }));
  await press("ลบ step 5");
  await press("เปิดหน้า");
  await within(panel()).findByText(/จะมีผลเมื่อเริ่มรันใหม่/);
  await press("ทำ step ถัดไป");
  await status("ทำครบทุก step แล้ว browser ยังเปิดอยู่");
  expect(executed).toHaveLength(3);
});

it("opens the inspector on the page where it stopped", async () => {
  const { user, events, modes, opened, path, press } = await openTest();
  await press("ชี้ element");
  await screen.findByRole("region", { name: /โหมดชี้/ });
  await press("ยกเลิก");
  await press("รันทีละ step");
  await started();
  await status("หยุดก่อน step 1");
  expect(opened).toHaveLength(2);
  await press("ทำ step ถัดไป");
  await status("หยุดก่อน step 3");
  await press("เปิด Inspector");
  await screen.findByRole("region", { name: /โหมดชี้/ });
  act(() => events().pointed({ kind: "button", name: "ค้นหา" }));
  await press("ยกเลิก");
  await button("เปิด Inspector");
  expect(modes.at(-1)).toBe("off");
  await press("ชี้ใหม่");
  await screen.findByRole("region", { name: /โหมดชี้/ });
  act(() => events().picked(picked()));
  await screen.findByText("เจอ 1 ตัว", { exact: false });
  await press("ใช้กับ step 3 แทนของเดิม");
  await press("ลองหาใน browser");
  await screen.findAllByText("เจอ 1");
  await press("บันทึก");
  await screen.findByRole("button", { name: "บันทึกแล้ว" });
  const saved = await readFile(join(path, file), "utf8");
  expect(parseTest(file, saved).test.steps?.[2]).toMatchObject({
    click: { name: "ค้นหา" },
  });
  events().closed();
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "รันทีละ step" })).toBeNull(),
  );
  await user.click(nav("เทสต์ทั้งหมด"));
});

it("saves first and says why it cannot start", async () => {
  const { user, path, press } = await openTest();
  await user.click(
    await screen.findByRole("checkbox", { name: "ใช้งาน step 2" }),
  );
  await press("รันทีละ step");
  await started();
  await status("หยุดก่อน step 1");
  expect(await readFile(join(path, file), "utf8")).not.toContain("enabled");
  await press("หยุด");
  await button("รันทีละ step");
});

it("shows an error that ends it", async () => {
  const path = await shop({ [file]: text, "flows/pay.flow.yaml": flow });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("เปิด ซื้อของ"));
  await user.click(await button("รันทีละ step"));
  await started();
  await status("browser นี้ run ทีละ step ไม่ได้");
  await user.click(await button("ปิดแผงนี้"));
  expect(screen.queryByRole("region", { name: "รันทีละ step" })).toBeNull();
});

const steps = ["/a", "/b", "/c"].map((goto, from) => ({
  id: `steps:${from}`,
  phase: "steps" as const,
  step: { goto },
  from,
}));

it("finds what changed since the start", () => {
  const start = placedSteps(steps);
  const [a, b, c] = steps as [
    (typeof steps)[0],
    (typeof steps)[0],
    (typeof steps)[0],
  ];
  const place = (index: number) => ({ phase: "steps" as const, index });
  expect(changesSince(start, steps, [])).toEqual({
    changes: [],
    isComplete: true,
    needsRestart: false,
  });
  expect(changesSince(start, [a, c, b], [])).toMatchObject({
    changes: [],
    needsRestart: true,
  });
  expect(
    changesSince(start, [a, { ...c, step: { goto: "" } }], [place(0)]),
  ).toEqual({
    changes: [
      { ...place(1), step: { goto: "/b", enabled: false } },
      { ...place(2), step: { goto: "" } },
    ],
    isComplete: false,
    needsRestart: false,
  });
  const renumbered = steps.map((item) => ({ ...item, id: `new:${item.from}` }));
  expect(changesSince(start, renumbered, [])).toMatchObject({ changes: [] });
  expect(
    changesSince(start, [a, b, { ...c, phase: "afterEach" }], [place(2)]),
  ).toMatchObject({ changes: [], needsRestart: true });
});
