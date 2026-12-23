// @vitest-environment jsdom
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { button, fakeDriver, nav, openApp, pick, shop } from "./open-app.js";

const file = "tests/find.probe.yaml";
const csv = "data/words.csv";
const text = (data = "") =>
  `name: ค้นหา\n${data}steps:\n  - goto: "/?q=\${word}"\n`;
const bound = text(`data: ${csv}\n`);
const table = "word,password\nหูฟัง,hunter22\nลำโพง,hunter33\n";

async function openTest(
  files: Record<string, string>,
  options: Parameters<typeof openApp>[0] = {},
) {
  const path = await shop(files);
  if (!files[csv]) await rm(join(path, "data"), { recursive: true });
  const app = await openApp({ projects: [path], ...options });
  await app.user.click(await button("เปิด ค้นหา"));
  await screen.findByRole("region", { name: "ข้อมูลทดสอบ" });
  const read = (name: string) => readFile(join(path, name), "utf8");
  return { ...app, path, read };
}

const cell = (name: string) => screen.findByLabelText<HTMLInputElement>(name);
const page = () => document.body.textContent ?? "";

describe("test data in the step editor", () => {
  it("tells where to put a file when there is none", async () => {
    await openTest({ [file]: text() });
    expect(page()).toContain("วางไฟล์ .csv หรือ .xlsx ในโฟลเดอร์ data/");
    expect(screen.queryByRole("combobox", { name: "ไฟล์ข้อมูลทดสอบ" })).toBeNull();
  });

  it("chooses a file, which gives the variables their values", async () => {
    const { user, read } = await openTest({ [file]: text(), [csv]: table });
    await screen.findByText("ยังไม่มีค่าของ ${word}");
    await pick(user, "ไฟล์ข้อมูลทดสอบ", csv);
    expect((await cell("แถวที่ 2 word")).value).toBe("ลำโพง");
    expect(await read(file)).toBe(bound);
    await waitFor(() => expect(page()).not.toContain("ยังไม่มีค่าของ"));
    await pick(user, "ไฟล์ข้อมูลทดสอบ", "ไม่ใช้ตาราง");
    await waitFor(async () => expect(await read(file)).toBe(text()));
  });

  it("edits cells, and adds and removes rows", async () => {
    const { user, read } = await openTest({ [file]: bound, [csv]: table });
    expect((await cell("แถวที่ 1 password")).type).toBe("password");
    const word = await cell("แถวที่ 1 word");
    await user.clear(word);
    await user.type(word, "เมาส์");
    await user.click(await cell("แถวใหม่ word"));
    await user.keyboard("จอ");
    await user.tab();
    await user.keyboard("hunter44");
    await user.tab();
    await waitFor(async () =>
      expect(await read(csv)).toBe(
        "word,password\nเมาส์,hunter22\nลำโพง,hunter33\nจอ,hunter44\n",
      ),
    );
    await user.click(await button("ลบแถวที่ 2"));
    await user.click(await button("ยกเลิก"));
    await user.click(await button("ลบแถวที่ 2"));
    await user.click(await button("ลบแถวนี้"));
    await waitFor(async () =>
      expect(await read(csv)).toBe(
        "word,password\nเมาส์,hunter22\nจอ,hunter44\n",
      ),
    );
  });

  it("loads the table again when the file was changed elsewhere", async () => {
    const { user, path } = await openTest({ [file]: bound, [csv]: table });
    const word = await cell("แถวที่ 1 word");
    await user.type(word, "ใหม่");
    await writeFile(join(path, csv), "word\nจากที่อื่น\n");
    await user.tab();
    await screen.findByText("ไฟล์นี้ถูกแก้จากนอกแอป");
    await user.click(await button("ปิด"));
    await waitFor(() => expect(word.value).toBe("จากที่อื่น"));
  });

  it("explains a file that cannot be used", async () => {
    await openTest({ [file]: bound, [csv]: "first word\na\n" });
    await screen.findByText("ใช้ไฟล์ข้อมูลทดสอบนี้ไม่ได้");
    expect(page()).toContain("เช่น first_word");
  });

  it("shows one result per row, and leads back to the row that failed", async () => {
    const driver = fakeDriver(async (step) => {
      if ("goto" in step && step.goto.includes("ลำโพง")) throw new Error("พัง");
    });
    const { user } = await openTest(
      { [file]: bound, [csv]: table },
      { driver },
    );
    await user.click(await button("รันเทสต์นี้"));
    await user.click(await button("ดูผลละเอียด"));
    await screen.findByRole("heading", { name: "ค้นหา · แถวที่ 2: ลำโพง" });
    expect(page()).toContain("ใช้ข้อมูลทดสอบแถวที่ 2: ลำโพง");
    await user.click(await button(/ค้นหา · แถวที่ 1: หูฟัง/));
    await screen.findByRole("heading", { name: "ค้นหา · แถวที่ 1: หูฟัง" });
    await user.click(await button(/ค้นหา · แถวที่ 2: ลำโพง/));
    await user.click(await button("ตรวจข้อมูลทดสอบแถวที่ 2"));
    const failed = (await cell("แถวที่ 2 word")).closest("tr");
    expect(failed?.getAttribute("aria-current")).toBe("true");
    expect(nav("เทสต์ทั้งหมด")).toBeTruthy();
  });
});
