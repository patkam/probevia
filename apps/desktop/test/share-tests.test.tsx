// @vitest-environment jsdom
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { button, folder, nav, openApp, pick, shop } from "./open-app.js";

const buy =
  "name: ซื้อของ\ndata: data/words.csv\nvariables: { token: abc }\nsteps:\n  - use: login\n  - click: { text: '${word} ${city}' }\n    thumbnail: .probevia/thumbs/0123456789abcdef.png\n  - upload: { into: { css: a }, files: gone.png }\n  - shell: { run: echo hi }\n";

const files = {
  ".probevia/thumbs/0123456789abcdef.png": "png",
  "data/words.csv": "word\nshoe\n",
  "flows/login.flow.yaml":
    "name: เข้าสู่ระบบ\nsteps:\n  - type: { into: { label: Password }, text: '${env.QA_PASSWORD}' }\n",
  "tests/buy.probe.yaml": buy,
  "tests/code.probe.ts":
    'import { test } from "@probevia/test";\ntest("โค้ด", async () => {});\n',
};

const dialog = async () => within(await screen.findByRole("dialog"));

async function exported(only = "ซื้อของ") {
  const path = await shop(files);
  const app = await openApp({ projects: [path] });
  const to = join(await folder(), "buy.zip");
  app.calls.saveTo = to;
  await app.user.click(await button("Export"));
  await app.user.click(await screen.findByRole("checkbox", { name: only }));
  await app.user.click(await button("บันทึกเป็นไฟล์"));
  await screen.findByRole("button", { name: /buy\.zip/ });
  return { ...app, path, to };
}

it("exports chosen tests and shows what goes with them", async () => {
  const { user, calls, to } = await exported();
  expect(calls.fileNames).toEqual(["buy.zip"]);
  const shown = await dialog();
  shown.getByText("ในไฟล์ buy.zip มี 4 ไฟล์");
  shown.getByText("flows/login.flow.yaml");
  shown.getByText("data/words.csv");
  shown.getByText("ภาพเล็กของ element 1 ภาพ");
  shown.getByText("token · tests/buy.probe.yaml");
  shown.getByText("gone.png");
  shown.getByText("city");
  shown.getByText("QA_PASSWORD");
  shown.getByText(/Export เทสต์ TypeScript ในแอปไม่ได้/);
  expect(shown.queryByRole("checkbox", { name: "โค้ด" })).toBeNull();
  await user.click(await button(/buy\.zip/));
  expect(calls.shown).toEqual([to]);
  await user.click(shown.getByRole("checkbox", { name: "ซื้อของ" }));
  expect(shown.queryByText("data/words.csv")).toBeNull();
  await user.click(shown.getByRole("checkbox", { name: "ทุกเทสต์" }));
  await shown.findByText("ในไฟล์ shop-tests.zip มี 5 ไฟล์");
  await user.click(shown.getByRole("checkbox", { name: "ทุกเทสต์" }));
  await user.click(await button("ปิด"));
});

it("exports one test from its page once its steps are saved", async () => {
  const { user, calls } = await openApp({ projects: [await shop(files)] });
  await user.click(await button("เปิดหน้าแรก"));
  await user.click(await button("Export"));
  await (await dialog()).findByText("ในไฟล์ smoke.probe.yaml มี 1 ไฟล์");
  await user.click(await button("บันทึกเป็นไฟล์"));
  expect(calls.fileNames).toEqual(["smoke.probe.yaml"]);
  await user.click(await button("ปิด"));
  await user.click(await button("ลบ step 1"));
  expect(screen.getByRole("button", { name: "Export" })).toHaveProperty(
    "disabled",
    true,
  );
  await user.click(nav("เทสต์ทั้งหมด"));
  await user.click(await button("Export"));
  await user.click(await screen.findByRole("checkbox", { name: "เปิดหน้าแรก" }));
  await screen.findByText("step ที่ยังไม่บันทึกจะไม่อยู่ในไฟล์");
  await user.click(await button("ปิด"));
  await user.click(await button("เปิด โค้ด"));
  await screen.findByText(/เทสต์นี้เขียนเป็นโค้ด TypeScript/);
  expect(screen.getByRole("button", { name: "Export" }).title).toContain(
    "TypeScript",
  );
});

it("says which file stops an export", async () => {
  const path = await shop({
    ...files,
    "flows/login.flow.yaml": "name: x\nsteps:\n  - clik: a\n",
  });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("Export"));
  await user.click(await screen.findByRole("checkbox", { name: "ซื้อของ" }));
  const shown = await dialog();
  await shown.findByText(/flows\/login\.flow\.yaml/);
  expect(shown.getByRole("button", { name: "บันทึกเป็นไฟล์" })).toHaveProperty(
    "disabled",
    true,
  );
});

it("imports a chosen file, warns about commands and lists what to set", async () => {
  const { to, user, calls, unmount } = await exported();
  unmount();
  const path = await shop();
  const other = await openApp({ projects: [path] });
  await other.user.click(await button("Import"));
  expect(screen.queryByRole("dialog")).toBeNull();
  other.calls.tests = [to];
  await other.user.click(await button("Import"));
  const shown = await dialog();
  await shown.findByText("echo hi");
  shown.getByText("มีคำสั่งที่จะรันบนเครื่องของคุณ");
  shown.getByText("ซื้อของ");
  shown.getByText("gone.png");
  const clash = shown.getByText("ซ้ำกับ flows/login.flow.yaml");
  expect(
    clash.compareDocumentPosition(shown.getByText("ซื้อของ")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await user.click(shown.getByRole("button", { name: "Import" }));
  await screen.findByText("Import แล้ว 1 เทสต์");
  expect(await readFile(join(path, "tests/buy.probe.yaml"), "utf8")).toBe(
    buy.replace("use: login", "use: login-2"),
  );
  await user.click((await dialog()).getByRole("button", { name: "ตั้งค่า" }));
  await screen.findByRole("heading", { name: "ตั้งค่า" });
  expect(calls.shown).toEqual([]);
});

it("takes dropped files and lets each clash be settled", async () => {
  const { path, to, user, calls } = await exported();
  await user.click(await button("ปิด"));
  act(() => calls.drop({ type: "over" }));
  await screen.findByText("วางไฟล์ .yaml หรือ .zip เพื่อ import");
  act(() => calls.drop({ type: "leave" }));
  expect(screen.queryByText(/^วางไฟล์/)).toBeNull();
  act(() => calls.drop({ type: "drop", files: [to] }));
  await screen.findByText(/เหมือนกันทั้งหมด/);
  expect(
    (await dialog()).getByRole("button", { name: "Import" }),
  ).toHaveProperty("disabled", true);
  await user.click(await button("ยกเลิก"));

  const test = join(path, "tests/buy.probe.yaml");
  const data = join(path, "data/words.csv");
  await writeFile(test, buy.replace("echo hi", "echo mine"));
  await writeFile(data, "word\nhat\n");
  act(() => calls.drop({ type: "drop", files: [to] }));
  await screen.findByText("ซ้ำกับ tests/buy.probe.yaml");
  await pick(user, "ทุกไฟล์ที่ซ้ำ", "เขียนทับ");
  await screen.findByText(/เขียนทับแล้วกู้คืนในแอปไม่ได้/);
  await pick(user, "ถ้าซ้ำ: data/words.csv", "ใช้ของเดิม");
  await writeFile(test, buy.replace("echo hi", "echo later"));
  await user.click((await dialog()).getByRole("button", { name: "Import" }));
  await screen.findByText(/ไฟล์เปลี่ยนไปหลังจากแสดงรายการ/);
  await user.click((await dialog()).getByRole("button", { name: "Import" }));
  await screen.findByText("Import แล้ว 1 เทสต์");
  expect(await readFile(test, "utf8")).toBe(buy);
  expect(await readFile(data, "utf8")).toBe("word\nhat\n");
  await user.click(await button("ปิด"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("imports reusable steps alone and shows the line of a broken file", async () => {
  const from = await folder({
    "open.flow.yaml": "name: Open\nsteps:\n  - goto: /\n",
    "bad.yaml": "name: bad\nsteps:\n  - clik: a\n",
    "note.txt": "",
  });
  const path = await shop();
  const { user, calls } = await openApp({ projects: [path], language: "en" });
  await button("Import");
  act(() => calls.drop({ type: "drop", files: [join(from, "note.txt")] }));
  await (await dialog()).findByText(/Only \.yaml, \.yml and \.zip/);
  await user.click(await button("Cancel"));
  act(() =>
    calls.drop({
      type: "drop",
      files: [join(from, "bad.yaml"), join(from, "open.flow.yaml")],
    }),
  );
  await screen.findByText("tests/bad.probe.yaml · line 3");
  await user.click((await dialog()).getByRole("button", { name: "Import" }));
  await screen.findByText("Imported");
  await readFile(join(path, "flows/open.flow.yaml"));
});
