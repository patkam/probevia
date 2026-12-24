// @vitest-environment jsdom
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { button, folder, nav, openApp, pick, shop } from "./open-app.js";

const files = {
  "tests/cart/add.probe.yaml":
    "name: ใส่ตะกร้า\ntags: [cart]\nbrowsers: [firefox]\nsteps:\n  - goto: /cart\n",
  "tests/find.probe.yaml":
    "name: Find a product\ntags: [search]\nneedsReview: true\nbeforeEach:\n  - goto: /\nsteps:\n  - shell: { run: echo hi }\n",
  "tests/code.probe.ts":
    'import { test } from "@probevia/test";\ntest("เขียนโค้ด", { tags: ["code"] }, async () => {});\n',
};

const names = () =>
  screen
    .queryAllByRole("button", { name: /^เปิด /, hidden: false })
    .map((item) => item.getAttribute("aria-label")?.replace("เปิด ", ""));

it("searches and filters as you type", async () => {
  const { user } = await openApp({ projects: [await shop(files)] });
  await screen.findByText("ใส่ตะกร้า");
  expect(names()).toHaveLength(4);
  const search = screen.getByLabelText("ค้นหาเทสต์");
  await user.type(search, "FIND");
  expect(names()).toEqual(["Find a product"]);
  await user.clear(search);
  await user.type(search, "#ca");
  expect(names()).toEqual(["ใส่ตะกร้า"]);
  await user.clear(search);
  await user.click(await button("Firefox"));
  expect(names()).toEqual(["ใส่ตะกร้า"]);
  await user.click(await button("WebKit"));
  await screen.findByText("ไม่มีเทสต์ที่ตรงกับตัวกรอง");
  await user.click(await button("ล้างตัวกรอง"));
  await user.click(await button("#search"));
  expect(names()).toEqual(["Find a product"]);
  await user.click(await button("#search"));
  await user.click(await button("Chromium"));
  await user.click(await button("ทุกเบราว์เซอร์"));
  await pick(user, "ชุดเทสต์", "cart");
  expect(names()).toEqual(["ใส่ตะกร้า"]);
  await pick(user, "ชุดเทสต์", "ไม่อยู่ในชุด");
  expect(names()).toHaveLength(3);
  await pick(user, "ชุดเทสต์", "ทุกชุด");
  expect(names()).toHaveLength(4);
});

it("edits tags and moves a test into a suite", async () => {
  const path = await shop(files);
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("แก้ชื่อเทสต์ tag และชุดของ Find a product"));
  await user.click(await button("เอา #search ออก"));
  const tag = screen.getByLabelText("Tag");
  await user.type(tag, "#ใหม่{Enter}ด่วน");
  await user.type(screen.getByLabelText("ชุด"), "cart/pay");
  await user.click(await button("บันทึก"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await screen.findByRole("rowheader", { name: "cart/pay" });
  const moved = join(path, "tests/cart/pay/find.probe.yaml");
  expect(await readFile(moved, "utf8")).toContain("tags: [ใหม่, ด่วน]");

  await user.click(await button("เขียนโค้ด"));
  await screen.findByText(/เทสต์นี้เขียนเป็นโค้ด TypeScript/);
  await user.click(await button("แก้ชื่อเทสต์ tag และชุด"));
  expect(screen.getByLabelText("ชื่อเทสต์")).toHaveProperty("disabled", true);
  await screen.findByText(/แก้ชื่อและ tag ของเทสต์ TypeScript/);
  await user.type(screen.getByLabelText("ชุด"), "code");
  await user.click(await button("บันทึก"));
  await screen.findByText("tests/code/code.probe.ts");
  await stat(join(path, "tests/code/code.probe.ts"));
  await writeFile(join(path, "tests/code/smoke.probe.yaml"), "taken");
  await user.click(await button("เทสต์ทั้งหมด"));
  await user.click(await button("แก้ชื่อเทสต์ tag และชุดของ เปิดหน้าแรก"));
  await user.type(screen.getByLabelText("ชุด"), "code");
  await user.click(await button("บันทึก"));
  await within(await screen.findByRole("dialog")).findByText(
    /มีไฟล์ smoke\.probe\.yaml อยู่ในชุด/,
  );
  await user.click(await button("ยกเลิก"));
  await screen.findByText("อ่านไฟล์เหล่านี้ไม่ได้");
});

it("renames a test from the list and from its page", async () => {
  const path = await shop(files);
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("แก้ชื่อเทสต์ tag และชุดของ Find a product"));
  await user.clear(screen.getByLabelText("ชื่อเทสต์"));
  await screen.findByText("ต้องมีชื่อเทสต์");
  expect(screen.getByRole("button", { name: "บันทึก" })).toHaveProperty(
    "disabled",
    true,
  );
  await user.type(screen.getByLabelText("ชื่อเทสต์"), "{Enter}ค้นหาสินค้า");
  await user.click(await button("บันทึก"));
  await user.click(await button("เปิด ค้นหาสินค้า"));
  await screen.findByRole("heading", { name: "ค้นหาสินค้า" });
  await user.click(await button("แก้ชื่อเทสต์ tag และชุด"));
  await user.type(screen.getByLabelText("ชื่อเทสต์"), " 2{Enter}");
  await screen.findByRole("heading", { name: "ค้นหาสินค้า 2" });
  expect(screen.queryByRole("dialog")).toBeNull();
  const text = await readFile(join(path, "tests/find.probe.yaml"), "utf8");
  expect(text).toBe(
    files["tests/find.probe.yaml"].replace("Find a product", "ค้นหาสินค้า 2"),
  );
});

it("duplicates a test and opens the copy", async () => {
  const path = await shop(files);
  const { user } = await openApp({ projects: [path] });
  expect(
    await screen.findByRole("button", { name: "ทำสำเนา เขียนโค้ด" }),
  ).toHaveProperty("disabled", true);
  await user.click(await button("ทำสำเนา ใส่ตะกร้า"));
  const name = screen.getByLabelText<HTMLInputElement>("ชื่อของสำเนา");
  expect(name.value).toBe("ใส่ตะกร้า (สำเนา)");
  await user.clear(name);
  await screen.findByText("ต้องมีชื่อเทสต์");
  await user.type(name, "{Enter}ใส่ตะกร้า (สำเนา){Enter}");
  await screen.findByRole("heading", { name: "ใส่ตะกร้า (สำเนา)" });
  const file = "tests/cart/ใส่ตะกร้า (สำเนา).probe.yaml";
  await screen.findByText(file);
  expect(await readFile(join(path, file), "utf8")).toBe(
    files["tests/cart/add.probe.yaml"].replace("ใส่ตะกร้า", "ใส่ตะกร้า (สำเนา)"),
  );
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("ทำสำเนา ใส่ตะกร้า"));
  await screen.findByDisplayValue("ใส่ตะกร้า (สำเนา 2)");
  await user.click(await button("ยกเลิก"));
  expect(names()).toHaveLength(5);
});

it("deletes a test with its unsaved steps after asking", async () => {
  const path = await shop(files);
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("ลบ Find a product"));
  await user.click(await button("ยกเลิก"));
  await user.click(await button("ลบ Find a product"));
  await screen.findByText(/tests\/find\.probe\.yaml/);
  await user.click(await button("ลบเลย"));
  await waitFor(() => expect(names()).toHaveLength(3));
  expect(await readdir(join(path, "tests"))).not.toContain("find.probe.yaml");

  await user.click(await button("ใส่ตะกร้า"));
  await user.click(await button("ลบ step 1"));
  await screen.findByText("ยังไม่บันทึก");
  await user.click(await button("ลบ ใส่ตะกร้า"));
  await user.click(await button("ลบเลย"));
  await waitFor(() => expect(names()).toHaveLength(2));
  await writeFile(
    join(path, "tests/cart/add.probe.yaml"),
    files["tests/cart/add.probe.yaml"],
  );
  await button("เปิด ใส่ตะกร้า");
  expect(screen.queryByText("ยังไม่บันทึก")).toBeNull();
});

it("names the other tests of a TypeScript file before deleting it", async () => {
  const path = await shop({
    "tests/two.probe.ts":
      'import { test } from "@probevia/test";\ntest("one", async () => {});\ntest("two", async () => {});\n',
  });
  const { user } = await openApp({ projects: [path], language: "en" });
  await user.click(await button("Delete one"));
  const dialog = within(await screen.findByRole("dialog"));
  dialog.getByText("two");
  await user.click(await button("Delete"));
  await waitFor(() => expect(screen.queryByText("two")).toBeNull());
});

it("shows the steps of a test and warns about shell commands", async () => {
  const path = await shop(files);
  const { user } = await openApp({ projects: [path], language: "en" });
  await user.click(await button("Find a product"));
  await screen.findByRole("heading", { name: "Find a product" });
  expect(
    screen.getByText("This test runs commands on your computer"),
  ).toBeTruthy();
  await screen.findByRole("heading", { name: "Before the test" });
  expect(
    screen.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual(["1Open /On", "1Run command echo hiOn"]);
  await writeFile(
    join(path, "tests/find.probe.yaml"),
    "name: Find a product\nsteps:\n  - goto: /changed\n",
  );
  await screen.findByText("/changed");
  const { rm } = await import("node:fs/promises");
  await rm(join(path, "tests/find.probe.yaml"));
  await screen.findByText(/This test is gone/);
  await user.click(await button("Go to Tests"));
  await screen.findByRole("table");
});

it("switches the language of the page at once", async () => {
  const path = await folder({
    "probevia.config.yaml": "version: 1\nname: x\n",
    "tests/a.probe.yaml": "name: a\nsteps:\n  - clik: x\n",
  });
  const { user, calls } = await openApp({ projects: [path] });
  await screen.findByText("อ่านไฟล์เหล่านี้ไม่ได้");
  await user.click(await button("English"));
  await screen.findByText("These files cannot be read");
  expect(document.documentElement.lang).toBe("en");
  expect(calls.saved).toMatchObject({ language: "en" });
  expect(document.body.textContent).not.toMatch(
    /[\u0e00-\u0e7f](?<!ไทย|ไท|ไ)/u,
  );
  await user.click(nav("Settings"));
  await user.click(
    within(
      await screen.findByRole("group", { name: "App language" }),
    ).getByRole("button", { name: "ไทย" }),
  );
  await screen.findByRole("heading", { name: "ตั้งค่า" });
  expect(calls.saved).toMatchObject({ language: "th" });
});
