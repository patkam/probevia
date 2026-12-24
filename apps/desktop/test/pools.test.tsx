// @vitest-environment jsdom
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { button, fakeDriver, folder, nav, openApp, pick } from "./open-app.js";

afterEach(() => {
  vi.restoreAllMocks();
});

const config =
  "version: 1\nname: ร้าน\nsettings: { browser: chromium }\nenvironments: { uat: {}, staging: {} }\ndefaultEnv: uat\n";
const test = (name: string, reference: string) =>
  `name: ${name}\nsteps:\n  - goto: https://example.com\n  - type: { into: { label: a }, text: "${reference}" }\n`;

const shop = (files: Record<string, string> = {}) =>
  folder({
    "probevia.config.yaml": config,
    "tests/buy.probe.yaml": test("ใช้คูปอง", "${pool.coupon.code}"),
    ...files,
  });

const lines = (count: number, from = 1) =>
  Array.from({ length: count }, (_, index) => `C-${from + index}\n`).join("");

const rowsOf = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);

const menu = "ข้อมูลใช้ครั้งเดียว";

it("adds pasted rows to the pool and its file", async () => {
  const path = await shop({ "pools/uat/coupon.csv": "code\nC-1\n" });
  const file = join(path, "pools/uat/coupon.csv");
  const { user, calls } = await openApp({ projects: [path] });
  await user.click(nav(menu));
  await screen.findByText("เหลือ 1 จาก 1");
  screen.getByText("เหลือน้อย: 1 แถว เติมข้อมูลก่อนรันเทสต์ที่ใช้ pool นี้");
  screen.getByText("${pool.coupon.code}");
  await user.click(await button("นำเข้า CSV"));
  const box = screen.getByLabelText(/^วาง CSV/);
  fireEvent.change(box, { target: { value: lines(101) } });
  await user.click(await button("นำเข้า"));
  await screen.findByText("เพิ่ม 100 แถวเข้า coupon");
  screen.getByText("ข้าม 1 แถวที่ซ้ำกับของเดิม");
  await screen.findByText("เหลือ 101 จาก 101");
  expect(await readFile(file, "utf8")).toBe(`code\n${lines(101)}`);
  expect(screen.queryByLabelText(/^วาง CSV/)).toBeNull();

  calls.csv = join(path, "more.csv");
  await writeFile(calls.csv, "wrong\n1\n");
  await user.click(await button("นำเข้า CSV"));
  await user.click(await button("เลือกไฟล์ CSV"));
  await screen.findByText(/คอลัมน์ไม่ตรงกับ pool "coupon"/);
  await writeFile(calls.csv, "code\nC-900\n");
  await user.click(await button("เลือกไฟล์ CSV"));
  await screen.findByText("เหลือ 102 จาก 102");
  await waitFor(() => expect(screen.queryByLabelText(/^วาง CSV/)).toBeNull());
  calls.csv = undefined;
  await user.click(await button("นำเข้า CSV"));
  await user.click(await button("เลือกไฟล์ CSV"));
  await user.click(await button("ยกเลิก"));
  expect(screen.queryByLabelText(/^วาง CSV/)).toBeNull();
});

it("makes the first pool of an environment", async () => {
  const path = await shop({ "pools/uat/coupon.csv": "code\nC-1\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav(menu));
  await screen.findByRole("table", { name: "coupon" });
  await user.click(await button("staging"));
  await screen.findByText("ยังไม่มี pool ใน environment นี้");
  await user.click(await button("เพิ่ม pool"));
  const name = screen.getByLabelText("ชื่อ pool");
  await user.type(name, "a/b");
  screen.getByText("ชื่อนี้ใช้ไม่ได้");
  await user.clear(name);
  await user.type(name, "phone");
  fireEvent.change(screen.getByLabelText(/^วาง CSV/), {
    target: { value: "number,name\n081,ก\n" },
  });
  await user.click(await button("นำเข้า"));
  await screen.findByText("เพิ่ม 1 แถวเข้า phone");
  await pick(user, "คอลัมน์", "name");
  await screen.findByText("${pool.phone.name}");
  await user.click(await button("เพิ่ม pool"));
  await screen.findByRole("heading", { name: "เพิ่ม pool" });
  await user.click(await button(/^phone/));
  await screen.findByRole("table", { name: "phone" });
  await user.click(await button("uat"));
  await screen.findByRole("table", { name: "coupon" });
});

it("follows the rows while tests run, and gives back a reserved row", async () => {
  const path = await shop({
    "pools/uat/coupon.csv":
      "code,password\nC-1,hush-1\nC-2,hush-2\nC-3,hush-3\n",
  });
  const goto = Promise.withResolvers<void>();
  const typing = Promise.withResolvers<void>();
  const { user, container } = await openApp({
    projects: [path],
    driver: fakeDriver((step) =>
      "goto" in step ? goto.promise : typing.promise,
    ),
  });
  await user.click(await button("รัน ใช้คูปอง"));
  await screen.findAllByRole("img", { name: "กำลังทำ" });
  await user.click(nav(menu));
  await screen.findByText("ใช้คูปอง · กำลังรัน");
  expect(rowsOf("coupon")[0]).toContain("C-1••••••จองอยู่");
  expect(container.textContent).not.toContain("hush");
  await user.click(await button("คืนแถว 1 เป็นว่าง"));
  await screen.findByText("จองอยู่ 0");
  goto.resolve();
  await waitFor(() => expect(rowsOf("coupon")[1]).toContain("ใช้แล้ว"));
  expect(rowsOf("coupon")[0]).toContain("ว่าง");
  await user.click(await button("ใช้แล้ว"));
  expect(rowsOf("coupon")).toEqual([expect.stringContaining("C-2")]);
  screen.getByText("แสดง 1 จาก 3 แถว");
  await user.click(await button("ว่าง"));
  expect(rowsOf("coupon")).toHaveLength(2);
  typing.resolve();
  await user.click(await button("ทั้งหมด"));
  await user.click(await button("ใช้คูปอง"));
  await screen.findByRole("heading", { name: /ใช้คูปอง/ });
});

it("leads from an empty pool on the dashboard to adding rows", async () => {
  const path = await shop({
    "pools/uat/coupon.csv": "code\n",
    "pools/uat/many.csv": `code\n${lines(9)}`,
    "pools/uat/some.csv": `code\n${lines(4)}`,
  });
  const { user } = await openApp({ projects: [path], stayOnDashboard: true });
  const look = await screen.findByRole("list", { name: "ควรดูก่อน" });
  await within(look).findByText("หมดแล้ว เทสต์ที่ใช้ pool นี้จะหยุดก่อนรัน");
  within(look).getByText("เหลือ 4 จาก 4 แถว");
  expect(within(look).queryByText("Data pool: many")).toBeNull();
  await user.click(await button("เติมข้อมูล Data pool: coupon"));
  await screen.findByRole("heading", { name: "coupon" });
  await screen.findByLabelText(/^วาง CSV/);
  screen.getByText(/^pool นี้หมดแล้ว/);
});

it("says which pool stopped a run, and opens it", async () => {
  const path = await shop({ "pools/uat/coupon.csv": "code\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("รัน ใช้คูปอง"));
  const dialog = await screen.findByRole("dialog", {
    name: "ข้อมูลใช้ครั้งเดียวไม่พอ ยังไม่ได้เริ่มรัน",
  });
  expect(dialog.textContent).toContain('pool "coupon"');
  expect(dialog.textContent).toContain("ขาดอีก 1 แถว");
  await user.click(within(dialog).getByRole("button", { name: "เติมข้อมูล" }));
  await screen.findByRole("heading", { name: "coupon" });
  await screen.findByLabelText(/^วาง CSV/);
});

it("warns from the number the user sets", async () => {
  const path = await shop({ "pools/uat/coupon.csv": `code\n${lines(8)}` });
  const { user } = await openApp({ projects: [path], language: "en" });
  await user.click(nav("Data pools"));
  const field = await screen.findByLabelText("Warn when this many are left");
  expect(screen.queryByText(/^Running low/)).toBeNull();
  fireEvent.change(field, { target: { value: "-1" } });
  await screen.findByRole("alert");
  fireEvent.change(field, { target: { value: "8" } });
  fireEvent.blur(field);
  await screen.findByText(/^Running low: 8 rows left/);
  expect(await readFile(join(path, "probevia.config.yaml"), "utf8")).toContain(
    "warnAt: 8",
  );
});

it("explains a pool file that cannot be read", async () => {
  const path = await shop({ "pools/uat/coupon.csv": "code\na,b\n" });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav(menu));
  await screen.findByText("จำนวนช่องไม่เท่ากับหัวตาราง");
  screen.getByText(/บรรทัด 2/);
});

it("draws only the rows in view of a long pool, in a project with many environments", async () => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(320);
  const names = ["a", "b", "c", "d", "e"];
  const path = await shop({
    "probevia.config.yaml": `version: 1\nname: x\nenvironments: { ${names.map((name) => `${name}: {}`).join(", ")} }\n`,
    "pools/a/long.csv": `code\n${lines(501)}`,
  });
  const { user } = await openApp({ projects: [path] });
  await user.click(nav(menu));
  await screen.findByText("แสดง 501 จาก 501 แถว");
  await waitFor(() => expect(rowsOf("long").length).toBeGreaterThan(5));
  expect(rowsOf("long").length).toBeLessThan(60);
  await pick(user, "Environment", "e");
  await screen.findByText("ยังไม่มี pool ใน environment นี้");
});
