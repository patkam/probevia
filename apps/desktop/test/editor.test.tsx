// @vitest-environment jsdom
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseTest, updateConfig } from "@probevia/core";
import type { Step } from "@probevia/schema";
import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { button, nav, openApp, pick, shop } from "./open-app.js";

const file = "tests/buy.probe.yaml";
const text = `name: ซื้อของ
steps:
  # เปิดร้านก่อน
  - goto: /
  - click: { role: button, name: ซื้อ } # ปุ่มใหญ่
  - expect: { text: สำเร็จ }
`;

async function openEditor(content = text, files: Record<string, string> = {}) {
  const path = await shop({ [file]: content, ...files });
  const app = await openApp({ projects: [path] });
  await app.user.click(await button("เปิด ซื้อของ"));
  const read = () => readFile(join(path, file), "utf8");
  const save = async () => {
    await app.user.click(await button("บันทึก"));
    await screen.findByRole("button", { name: "บันทึกแล้ว" });
    return read();
  };
  const firstStep = async (): Promise<Step | undefined> =>
    parseTest(file, await save()).test.steps[0];
  return { ...app, path, read, save, firstStep };
}

const sentences = () =>
  screen
    .getAllByRole("button")
    .filter(({ id }) => id.startsWith("step-sentence-"))
    .map(({ textContent }) => textContent);

const field = (name: string | RegExp) => screen.findByLabelText(name);

async function fill(user: UserEvent, name: string | RegExp, value: string) {
  const input = await field(name);
  await user.clear(input);
  if (value !== "") {
    await user.type(input, value.replace(/[{[]/g, "$&$&"));
  }
}

const choose = async (user: UserEvent, group: string, name: string | RegExp) =>
  user.click(
    within(await screen.findByRole("group", { name: group })).getByRole(
      "button",
      { name },
    ),
  );

async function add(user: UserEvent, group: string, kind?: string) {
  await user.click(
    within(await screen.findByRole("group", { name: "เพิ่ม step" })).getByRole(
      "button",
      { name: group },
    ),
  );
  if (kind)
    await user.click(await screen.findByRole("menuitem", { name: kind }));
}

describe("the list of steps", () => {
  it("moves, switches off and deletes steps with the keyboard", async () => {
    const { user, save } = await openEditor();
    await screen.findByText("ซื้อ");
    expect(sentences()).toHaveLength(3);
    (await button("เลื่อน step 1 ลง")).focus();
    await user.keyboard("{Enter}");
    expect(sentences()).toEqual([
      "คลิกปุ่ม ซื้อ",
      "เปิดหน้า /",
      "ตรวจว่าเห็นข้อความ สำเร็จ",
    ]);
    expect(document.activeElement).toBe(await button("เลื่อน step 2 ลง"));
    await user.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("เปิดหน้า /");
    (await button("เลื่อน step 3 ขึ้น")).focus();
    await user.keyboard("{Enter}");
    screen.getByLabelText("ใช้งาน step 1").focus();
    await user.keyboard(" ");
    (await button("ลบ step 3")).focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("เปิดหน้า /");
    expect(await save()).toBe(`name: ซื้อของ
steps:
  - click: { role: button, name: ซื้อ } # ปุ่มใหญ่
    enabled: false
  # เปิดร้านก่อน
  - goto: /
`);
    await user.click(screen.getByLabelText("ใช้งาน step 1"));
    expect(await save()).not.toContain("enabled");
  });

  it("drags a step to another place", async () => {
    const rowHeight = 40;
    const measure = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const list = [...document.querySelectorAll("li")];
        const index = list.findIndex((row) => row.contains(this));
        return new DOMRect(0, Math.max(index, 0) * rowHeight, 300, rowHeight);
      });
    try {
      const { user } = await openEditor();
      (await button("ลาก step 1")).focus();
      await user.keyboard(" ");
      await screen.findByText("step 1 อยู่ที่ตำแหน่ง 1");
      await user.keyboard("{ArrowDown}");
      await screen.findByText("step 1 อยู่ที่ตำแหน่ง 2");
      await user.keyboard(" ");
      await waitFor(() => expect(sentences()[0]).toBe("คลิกปุ่ม ซื้อ"));
      (await button("ลาก step 1")).focus();
      await user.keyboard(" ");
      await screen.findByText("step 1 อยู่ที่ตำแหน่ง 1");
      await user.keyboard("{Escape}");
      await screen.findByText("ยกเลิกการย้าย step 1");
      expect(sentences()[0]).toBe("คลิกปุ่ม ซื้อ");
    } finally {
      measure.mockRestore();
    }
  });

  it("shows the picture of an element that was recorded", async () => {
    const path = await shop({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - click: { text: ซื้อ }\n    thumbnail: .probevia/thumbs/one.png\n  - click: { text: ลบ }\n    thumbnail: .probevia/thumbs/gone.png\n",
      ".probevia/thumbs/one.png": "png",
    });
    const { user } = await openApp({ projects: [path] });
    await user.click(await button("a"));
    const picture = await screen.findByRole<HTMLImageElement>("img", {
      name: "ภาพของ element ใน step 1",
    });
    expect(picture.src).toMatch(/^data:image\/png;base64,/);
    expect(screen.queryByRole("img", { name: /step 2/ })).toBeNull();
  });

  it("moves a step before the test and back into an empty test", async () => {
    const { user, save } = await openEditor(
      "name: ซื้อของ\nsteps:\n  - goto: /\n",
    );
    await pick(user, "อยู่ในช่วง", "ก่อนเทสต์");
    await screen.findByRole("heading", { name: "ก่อนเทสต์" });
    await screen.findByText("เทสต์ต้องมีอย่างน้อย 1 step ในขั้นตอนของเทสต์");
    expect(await screen.findByRole("button", { name: "บันทึก" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(await button("ลบ step 1"));
    await screen.findByText("ยังไม่มี step เพิ่มจากปุ่มด้านล่าง");
    await add(user, "เปิดหน้า");
    await fill(user, "URL", "/cart");
    expect(await save()).toBe("name: ซื้อของ\nsteps:\n  - goto: /cart\n");
  });
});

describe("adding a step", () => {
  const goto = (url: string) => `เปิดหน้า ${url}`;
  const addGoto = async (user: UserEvent, url: string) => {
    await add(user, "เปิดหน้า");
    await fill(user, "URL", url);
  };

  it("goes to the end until a step is picked, and says where", async () => {
    const { user } = await openEditor(`name: ซื้อของ
beforeEach:
  - goto: /login
steps:
  - goto: /
  - goto: /cart
afterEach:
  - goto: /out
`);
    await screen.findByText(/^step ใหม่จะอยู่ท้ายรายการ/);
    await addGoto(user, "/end");
    await screen.findByText("step ใหม่จะอยู่ต่อจาก step 3");
    await user.click(screen.getByRole("button", { name: goto("/") }));
    await screen.findByText("step ใหม่จะอยู่ต่อจาก step 1");
    await addGoto(user, "/middle");
    await user.click(screen.getByRole("button", { name: goto("/login") }));
    await screen.findByText("step ใหม่จะอยู่ต่อจาก step 1 · ก่อนเทสต์");
    expect(sentences()).toEqual(
      ["/login", "/", "/middle", "/cart", "/end", "/out"].map(goto),
    );
  });

  it("goes to the end again after an undo", async () => {
    const { user } = await openEditor();
    await add(user, "เปิดหน้า");
    await user.click(await button("ลบ step 4"));
    await user.click(await button("ย้อนกลับ"));
    await user.click(await button("ย้อนกลับ"));
    await screen.findByText(/^step ใหม่จะอยู่ท้ายรายการ/);
    expect(sentences()).toHaveLength(3);
  });

  it("changes the number of steps on the page before it is saved", async () => {
    const { user } = await openEditor();
    await screen.findByText("3 step");
    await addGoto(user, "/cart");
    await screen.findByText("4 step");
    await user.click(await button("ลบ step 1"));
    await user.click(await button("ลบ step 1"));
    await screen.findByText("2 step");
    await screen.findByText("ยังไม่บันทึก");
  });
});

describe("forms", () => {
  const cases: {
    name: string;
    group: string;
    kind?: string;
    act(user: UserEvent): Promise<void>;
    step: Step;
  }[] = [
    {
      name: "a click",
      group: "คลิกหรือพิมพ์",
      kind: "คลิก",
      act: async (user) => {
        await fill(user, "ชื่อที่เห็น", "ตกลง");
        await user.click(await field("ต้องตรงทั้งคำ"));
        await pick(user, "ชนิด", "ลิงก์");
      },
      step: { click: { role: "link", name: "ตกลง", exact: true } },
    },
    {
      name: "typing",
      group: "คลิกหรือพิมพ์",
      kind: "พิมพ์",
      act: async (user) => {
        await fill(user, "ชื่อช่อง", "ค้นหา");
        await fill(user, "ข้อความที่พิมพ์", "a{b}");
        await fill(user, "รอไม่เกิน", "3s");
      },
      step: { type: { into: { label: "ค้นหา" }, text: "a{b}" }, timeout: "3s" },
    },
    {
      name: "a key",
      group: "คลิกหรือพิมพ์",
      kind: "กดปุ่มคีย์บอร์ด",
      act: async (user) => {
        await fill(user, "ปุ่ม", "Ctrl+A");
        await screen.findByText(/ใช้ชื่อปุ่ม Control/);
        await fill(user, "ปุ่ม", "Tab");
        await user.click(await field("กดในช่องที่ระบุ"));
        await fill(user, "ชื่อช่อง", "อีเมล");
      },
      step: { press: { key: "Tab", into: { label: "อีเมล" } } },
    },
    {
      name: "a choice of several options",
      group: "คลิกหรือพิมพ์",
      kind: "เลือกใน dropdown",
      act: async (user) => {
        await pick(user, "หาจาก", "Test ID");
        await fill(user, "ค่า test id", "size");
        await user.type(await field("ตัวเลือก"), "S{Enter}M");
      },
      step: { select: { from: { testId: "size" }, option: ["S", "M"] } },
    },
    {
      name: "a double click",
      group: "คลิกหรือพิมพ์",
      kind: "ดับเบิลคลิก",
      act: async (user) => {
        await pick(user, "หาจาก", "CSS selector");
        await fill(user, "Selector", "#row");
      },
      step: { doubleClick: { css: "#row" } },
    },
    {
      name: "a hover",
      group: "คลิกหรือพิมพ์",
      kind: "เลื่อนเมาส์ไปที่",
      act: async (user) => {
        await pick(user, "หาจาก", "CSS selector");
        await fill(user, "Selector", "#menu");
      },
      step: { hover: { css: "#menu" } },
    },
    {
      name: "an upload",
      group: "คลิกหรือพิมพ์",
      kind: "เลือกไฟล์อัปโหลด",
      act: async (user) => {
        await fill(user, "ชื่อช่อง", "รูป");
        await fill(user, "ไฟล์", "data/a.png");
      },
      step: { upload: { into: { label: "รูป" }, files: "data/a.png" } },
    },
    {
      name: "a text check",
      group: "ตรวจผล",
      kind: "ตรวจข้อความ",
      act: async (user) => {
        await pick(user, "ชนิด", "ข้อความสถานะ");
        await choose(user, "เปรียบเทียบ", "มีคำว่า");
        await fill(user, "ข้อความที่ต้องเจอ", "ใส่แล้ว");
      },
      step: { expect: { role: "status", text: { contains: "ใส่แล้ว" } } },
    },
    {
      name: "a value check",
      group: "ตรวจผล",
      kind: "ตรวจค่าในช่อง",
      act: async (user) => {
        await fill(user, "ชื่อช่อง", "จำนวน");
        await choose(user, "เปรียบเทียบ", "มีคำว่า");
        await choose(user, "เปรียบเทียบ", "ตรงกัน");
        await fill(user, "ค่าที่ต้องเจอ", "2");
      },
      step: { expect: { label: "จำนวน", value: "2" } },
    },
    {
      name: "a count between two numbers",
      group: "ตรวจผล",
      kind: "ตรวจจำนวน",
      act: async (user) => {
        await pick(user, "ชนิด", "รายการ");
        await fill(user, "จำนวน", "x");
        await screen.findByText("ต้องเป็นจำนวนเต็มตั้งแต่ 0");
        await fill(user, "จำนวน", "3");
        await choose(user, "เปรียบเทียบ", "ระหว่าง");
        await fill(user, "ถึง", "2");
        await screen.findByText("ต้องไม่น้อยกว่าค่าแรก");
        await fill(user, "ถึง", "5");
        await fill(user, "ตั้งแต่", "4");
      },
      step: { expect: { role: "listitem", count: { min: 4, max: 5 } } },
    },
    {
      name: "a largest count",
      group: "ตรวจผล",
      kind: "ตรวจจำนวน",
      act: async (user) => {
        await fill(user, "ชื่อที่เห็น", "ซื้อ");
        await choose(user, "เปรียบเทียบ", "อย่างน้อย");
        await choose(user, "เปรียบเทียบ", "ไม่เกิน");
        await fill(user, "จำนวน", "7");
      },
      step: { expect: { role: "button", name: "ซื้อ", count: { max: 7 } } },
    },
    {
      name: "an address check",
      group: "ตรวจผล",
      kind: "ตรวจ URL",
      act: async (user) => {
        await choose(user, "เปรียบเทียบ", "ตามรูปแบบ (regex)");
        await fill(user, "URL", "/cart$");
      },
      step: { expect: { url: { matches: "/cart$" } } },
    },
    {
      name: "waiting for time",
      group: "รอ",
      kind: "รอตามเวลา",
      act: async (user) => {
        expect(await field("เวลา")).toHaveProperty("value", "2s");
        await fill(user, "เวลา", "2");
        await screen.findByText("ต้องเป็นแบบ 500ms, 10s หรือ 1m");
        await fill(user, "เวลา", "2s");
      },
      step: { wait: "2s" },
    },
    {
      name: "waiting for an element",
      group: "รอ",
      kind: "รอ element",
      act: async (user) => {
        await pick(user, "หาจาก", "ข้อความ");
        await fill(user, "ข้อความที่เห็น", "กำลังโหลด");
        await choose(user, "รอจน", "หายไป");
      },
      step: { wait: { for: { text: "กำลังโหลด" }, state: "hidden" } },
    },
    {
      name: "a full-page screenshot",
      group: "ถ่ายภาพหน้าจอ",
      act: async (user) => {
        await fill(user, "ชื่อภาพ", "หน้าแรก");
        await choose(user, "พื้นที่", "ทั้งหน้า");
      },
      step: { screenshot: { name: "หน้าแรก", area: "fullPage" } },
    },
    {
      name: "a screenshot of one element",
      group: "ถ่ายภาพหน้าจอ",
      act: async (user) => {
        await fill(user, "ชื่อภาพ", "โลโก้");
        await choose(user, "พื้นที่", "เฉพาะ element");
        await pick(user, "หาจาก", "CSS selector");
        await fill(user, "Selector", ".logo");
      },
      step: {
        screenshot: {
          name: "โลโก้",
          area: "element",
          element: { css: ".logo" },
        },
      },
    },
    {
      name: "a cookie",
      group: "ตั้งค่า storage",
      act: async (user) => {
        await choose(user, "ที่เก็บ", "Cookie");
        await fill(user, "ชื่อ (key)", "sid");
        await fill(user, "ค่า", "1");
        await fill(user, "Domain", "example.com");
        await fill(user, "Path", "/a");
        await user.click(await field("httpOnly"));
        await user.click(await field("secure"));
        await user.click(await field("secure"));
      },
      step: {
        storage: {
          type: "cookie",
          key: "sid",
          value: "1",
          set: true,
          domain: "example.com",
          path: "/a",
          httpOnly: true,
        },
      },
    },
    {
      name: "a session value, chosen after a cookie",
      group: "ตั้งค่า storage",
      act: async (user) => {
        await choose(user, "ที่เก็บ", "Cookie");
        await user.click(await field("secure"));
        await choose(user, "ที่เก็บ", "sessionStorage");
        await fill(user, "ชื่อ (key)", "cart_id");
        await fill(user, "ค่า", "test-123");
        await screen.findByText("sessionStorage", { selector: "b" });
      },
      step: {
        storage: {
          type: "sessionStorage",
          key: "cart_id",
          value: "test-123",
          set: true,
        },
      },
    },
    {
      name: "a storage check",
      group: "ตรวจค่า storage",
      act: async (user) => {
        await fill(user, "ชื่อ (key)", "cart");
        await fill(user, "ค่าที่ต้องเจอ", "a");
        await choose(user, "เงื่อนไข", "มีคำว่า");
        await fill(user, "ค่าที่ต้องเจอ", "ab");
      },
      step: {
        storage: {
          type: "localStorage",
          key: "cart",
          expect: { contains: "ab" },
        },
      },
    },
    {
      name: "a check that a value is gone",
      group: "ตรวจค่า storage",
      act: async (user) => {
        await choose(user, "ที่เก็บ", "Cookie");
        await fill(user, "ชื่อ (key)", "sid");
        await choose(user, "เงื่อนไข", "มีค่านี้");
        await choose(user, "เงื่อนไข", "ไม่มีค่านี้");
      },
      step: {
        storage: { type: "cookie", key: "sid", expect: { exists: false } },
      },
    },
    {
      name: "clearing storage",
      group: "อื่น ๆ",
      kind: "ล้าง storage ทั้งหมด",
      act: async (user) => choose(user, "ที่เก็บ", "Cookie"),
      step: { storage: { type: "cookie", clear: true } },
    },
    {
      name: "a download",
      group: "อื่น ๆ",
      kind: "เก็บไฟล์ที่ดาวน์โหลด",
      act: async (user) => fill(user, "ชื่อไฟล์", "a.csv"),
      step: { download: "a.csv" },
    },
    {
      name: "a file check",
      group: "ตรวจไฟล์",
      act: async (user) => {
        await choose(user, "ตรวจไฟล์ไหน", "ระบุ path");
        await fill(user, "ไฟล์", "a.csv");
        await fill(user, "ข้อความที่ต้องมีในไฟล์", "ok");
        await fill(user, "ขนาดเล็กสุด (byte)", "9");
        await fill(user, "ขนาดใหญ่สุด (byte)", "8");
        await screen.findByText("ต้องไม่น้อยกว่าขนาดเล็กสุด");
        await fill(user, "ขนาดใหญ่สุด (byte)", "10");
        await fill(user, "ขนาดเล็กสุด (byte)", "");
        await fill(user, "SHA-256", "abc");
      },
      step: {
        file: {
          path: "a.csv",
          expect: { exists: true, contains: "ok", sizeMax: 10, sha256: "abc" },
        },
      },
    },
    {
      name: "a missing file",
      group: "ตรวจไฟล์",
      act: async (user) => {
        await choose(user, "ตรวจไฟล์ไหน", "ระบุ path");
        await fill(user, "ไฟล์", "a.csv");
        await choose(user, "เงื่อนไข", "ต้องไม่มีไฟล์");
      },
      step: { file: { path: "a.csv", expect: { exists: false } } },
    },
    {
      name: "an answer to a message box",
      group: "คลิกหรือพิมพ์",
      kind: "ตอบกล่องข้อความ",
      act: async (user) => {
        await choose(user, "ตอบว่า", "ยกเลิก");
        await choose(user, "ตอบว่า", "ตกลง");
      },
      step: { dialog: "accept" },
    },
    {
      name: "text for a message box",
      group: "คลิกหรือพิมพ์",
      kind: "ตอบกล่องข้อความ",
      act: async (user) => {
        await user.click(await field("กรอกข้อความในกล่องก่อนกดตกลง"));
        await fill(user, "ข้อความที่กรอก", "สมชาย");
        await user.click(await field("ตรวจข้อความในกล่อง"));
        await fill(user, "ข้อความที่ต้องเห็นในกล่อง", "ชื่อ");
      },
      step: {
        dialog: {
          answer: "accept",
          text: "สมชาย",
          message: { contains: "ชื่อ" },
        },
      },
    },
    {
      name: "a refusal of an exact message",
      group: "คลิกหรือพิมพ์",
      kind: "ตอบกล่องข้อความ",
      act: async (user) => {
        await user.click(await field("กรอกข้อความในกล่องก่อนกดตกลง"));
        await choose(user, "ตอบว่า", "ยกเลิก");
        await user.click(await field("ตรวจข้อความในกล่อง"));
        await fill(user, "ข้อความที่ต้องเห็นในกล่อง", "ลบไหม");
        await choose(user, "เปรียบเทียบ", "ตรงกัน");
      },
      step: { dialog: { answer: "dismiss", message: "ลบไหม" } },
    },
    {
      name: "another tab",
      group: "คลิกหรือพิมพ์",
      kind: "สลับหรือปิดแท็บ",
      act: async (user) => {
        await fill(user, "แท็บที่", "0");
        await fill(user, "แท็บที่", "3");
      },
      step: { tab: 3 },
    },
    {
      name: "the end of a tab",
      group: "คลิกหรือพิมพ์",
      kind: "สลับหรือปิดแท็บ",
      act: async (user) => {
        await choose(user, "ทำอะไร", "ปิดแท็บนี้");
        await choose(user, "ทำอะไร", "ไปที่แท็บ");
        await choose(user, "ทำอะไร", "ปิดแท็บนี้");
      },
      step: { tab: "close" },
    },
    {
      name: "a value to keep",
      group: "เก็บค่าจากหน้าเว็บ",
      act: async (user) => {
        await pick(user, "หาจาก", "Test ID");
        await fill(user, "ค่า test id", "order");
        await fill(user, "ชื่อตัวแปรที่เก็บ", "1a");
        await screen.findByText(/ห้ามขึ้นต้นด้วยตัวเลข/);
        await fill(user, "ชื่อตัวแปรที่เก็บ", "orderId");
        await fill(user, "เก็บเฉพาะส่วนที่ตรงกับ (regex)", "(");
        await screen.findByText("regex นี้เขียนไม่ถูก");
        await fill(user, "เก็บเฉพาะส่วนที่ตรงกับ (regex)", "A-");
      },
      step: {
        read: { from: { testId: "order" }, saveAs: "orderId", match: "A-" },
      },
    },
    {
      name: "a command",
      group: "อื่น ๆ",
      kind: "รันคำสั่งบนเครื่อง",
      act: async (user) => {
        await fill(user, "คำสั่ง", "ls");
        await fill(user, "รันในโฟลเดอร์", "data");
        await fill(user, "Exit code ที่ต้องได้", "1");
        await fill(user, "เก็บผลลัพธ์เป็นตัวแปร", "1a");
        await screen.findByText(/ห้ามขึ้นต้นด้วยตัวเลข/);
        await fill(user, "เก็บผลลัพธ์เป็นตัวแปร", "out");
      },
      step: {
        shell: { run: "ls", cwd: "data", expectExitCode: 1, saveAs: "out" },
      },
    },
  ];

  it.each(cases)("makes $name", async ({ group, kind, act, step }) => {
    const { user, firstStep } = await openEditor(
      "name: ซื้อของ\nsteps:\n  - goto: /\n",
    );
    await add(user, group, kind);
    await user.click(await button("เลื่อน step 2 ขึ้น"));
    await act(user);
    expect(await firstStep()).toEqual(step);
  });

  it("changes only the edited value in the file", async () => {
    const { user, save } = await openEditor();
    await user.click(await screen.findByText("ซื้อ"));
    await fill(user, "ชื่อที่เห็น", "ซื้อเลย");
    expect(await save()).toBe(text.replace("name: ซื้อ }", "name: ซื้อเลย }"));
  });

  it("shows what is missing and does not save it", async () => {
    const { user } = await openEditor();
    await add(user, "คลิกหรือพิมพ์", "คลิก");
    await screen.findByText("ต้องใส่ค่า");
    await screen.findByText("ยังไม่ครบ");
    await screen.findByText(/^ยังบันทึกไม่ได้/);
    expect(await screen.findByRole("button", { name: "บันทึก" })).toHaveProperty(
      "disabled",
      true,
    );
    await user.click(await button("ดูเป็น YAML (สำหรับ dev)"));
    await screen.findByText("ใส่ค่าของ step ให้ครบก่อน");
    await fill(user, "ชื่อที่เห็น", "ตกลง");
    await screen.findByText("- click: { role: button, name: ตกลง }");
    await user.click(await button("ซ่อน YAML"));
    await fill(user, "ชื่อที่เห็น", "");
    await user.click(await screen.findByText("สำเร็จ"));
    await user.click(await button("ไปที่ step นั้น"));
    await field("ชื่อที่เห็น");
  });

  it("changes the action of a step and keeps its element", async () => {
    const { user, save } = await openEditor();
    await user.click(await screen.findByText("ซื้อ"));
    await pick(user, "การกระทำ", "ตรวจว่าไม่เห็น");
    expect(sentences()[1]).toBe("ตรวจว่าไม่เห็นปุ่ม ซื้อ");
    expect(await save()).toContain(
      "expect: { role: button, name: ซื้อ, hidden: true }",
    );
  });

  it("shows the spare ways and keeps an unusual kind of element", async () => {
    await openEditor(
      "name: ซื้อของ\nsteps:\n  - click: { role: tree, name: a, fallback: [{ css: '#a' }] }\n",
    );
    await screen.findByText("วิธีหา element (สำรองอัตโนมัติ)");
    expect(
      (await screen.findByRole("combobox", { name: "ชนิด" })).textContent,
    ).toBe("tree");
  });
});

describe("variables and reusable steps", () => {
  const flows = {
    "flows/login.flow.yaml":
      "name: เข้าสู่ระบบ\nparams:\n  user: qa\n  password:\nsteps:\n  - goto: /login\n  - shell: { run: ls, saveAs: token }\n",
  };

  it("tells which variables have no value", async () => {
    const { user } = await openEditor(
      'name: ซื้อของ\nvariables: { item: รองเท้า }\nsteps:\n  - goto: "/${item}/${token}/${env.SHOP_KEY}"\n  - use: login\n    with: { password: x }\n  - goto: "/${token}"\n',
      flows,
    );
    await screen.findByText("ยังไม่มีค่าของ ${token}, ${env.SHOP_KEY}");
    await user.click(await button("เปิดหน้า /${token}"));
    expect(screen.queryByText(/^ยังไม่มีค่าของ/)).toBeNull();
  });

  it("shows what each variable stands for in the chosen environment", async () => {
    const expected = {
      word: "dev: หูฟัง",
      empty: "dev: ค่าว่าง",
      pin: "dev: ค่าลับ ใส่ค่าแล้ว",
      apiKey: "dev: ค่าลับ ใส่ค่าแล้ว",
      gone: "dev: ยังไม่มีค่า",
      item: "ค่ามาจากเทสต์หรือตารางข้อมูลทดสอบ",
      lastDownload: "ค่ามาจาก step ก่อนหน้า",
      "unique.id": "สร้างใหม่ทุกครั้งที่รัน จึงไม่ซ้ำกัน",
      "pool.phone.number": "แถวว่างจากข้อมูลใช้ครั้งเดียว phone",
    };
    const names = Object.keys(expected);
    const url = names.map((name) => `\${${name}}`).join("/");
    const { path, user } = await openEditor(
      `name: ซื้อของ\nvariables: { item: รองเท้า }\nsteps:\n  - download: a.csv\n  - goto: "/${url}"\n`,
      {
        "pools/dev/phone.csv": "number\n1\n",
        ".env.dev": "SECRET_PIN=very-secret\n",
      },
    );
    const config = join(path, "probevia.config.yaml");
    await updateConfig(config, [
      {
        path: ["environments", "dev", "variables"],
        value: { word: "หูฟัง", empty: "", pin: "${env.SECRET_PIN}", x: "typed" },
      },
    ]);
    const written = await readFile(config, "utf8");
    await writeFile(config, written.replace("x: typed", "apiKey: typed"));
    const partOf = async (name: string) =>
      (await screen.findAllByText(`\${${name}}`))[0] as HTMLElement;
    await user.click((await partOf("word")).closest("button") as HTMLElement);
    await screen.findByText("dev: หูฟัง");
    const shown: Record<string, string | null> = {};
    for (const name of names) {
      const part = await partOf(name);
      await user.hover(part);
      shown[name] = (await screen.findByRole("tooltip")).textContent;
      await user.unhover(part);
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
    expect(shown).toEqual(expected);
    expect(document.body.innerHTML).not.toMatch(/very-secret|typed/);
  });

  it("knows the columns of a data pool", async () => {
    await openEditor(
      'name: ซื้อของ\nsteps:\n  - goto: "/${pool.phone.number}/${pool.phone.x}/${pool.y.z}"\n',
      { "pools/dev/phone.csv": "number\n1\n" },
    );
    await screen.findByText("ยังไม่มีค่าของ ${pool.phone.x}, ${pool.y.z}");
  });

  it("chooses reusable steps and fills in their values", async () => {
    const { user, firstStep } = await openEditor(
      "name: ซื้อของ\nsteps:\n  - goto: /\n",
      flows,
    );
    await add(user, "เรียกใช้ขั้นตอน");
    await user.click(await button("เลื่อน step 2 ขึ้น"));
    await choose(user, "ขั้นตอนที่เรียกใช้", /^เข้าสู่ระบบ/);
    await screen.findByText("/login");
    await screen.findByText("ยังไม่ได้ส่งค่า password");
    await screen.findByText("ต้องใส่ค่า");
    await fill(user, "password", "1");
    await fill(user, "user", "me");
    await fill(user, "user", "");
    expect(await firstStep()).toEqual({
      use: "login",
      with: { password: "1" },
    });
    await fill(user, "password", "");
    expect(await firstStep()).toEqual({ use: "login" });
  });

  it("says when the project has no reusable steps", async () => {
    const path = await shop({ [file]: text });
    await rm(join(path, "flows"), { recursive: true });
    const { user } = await openApp({ projects: [path] });
    await user.click(await button("เปิด ซื้อของ"));
    await add(user, "เรียกใช้ขั้นตอน");
    await screen.findByText(/ยังไม่มีขั้นตอนที่ใช้ซ้ำ/);
  });
});

describe("saving", () => {
  it("keeps unsaved steps on other pages and saves before a run", async () => {
    const { user, read } = await openEditor();
    await screen.findByText("ซื้อ");
    await add(user, "เปิดหน้า");
    await fill(user, "URL", "/cart");
    expect(
      screen.getByRole("button", { name: "แก้ชื่อเทสต์ tag และชุด" }),
    ).toHaveProperty("disabled", true);
    await user.click(nav("เทสต์ทั้งหมด"));
    await screen.findByText("ยังไม่บันทึก");
    expect(
      screen.getByRole("button", { name: "แก้ชื่อเทสต์ tag และชุดของ ซื้อของ" }),
    ).toHaveProperty("disabled", true);
    await user.click(await button("เปิด ซื้อของ"));
    await screen.findByText("/cart");
    await user.click(await button("บันทึกและรัน"));
    await screen.findByText("ผ่านทั้งหมด");
    expect(await read()).toContain("- goto: /cart");
  });

  it("lets the user choose when the file changed outside the app", async () => {
    const { user, path, read } = await openEditor();
    await screen.findByText("ซื้อ");
    await add(user, "เปิดหน้า");
    await fill(user, "URL", "/mine");
    const outside = text.replace("สำเร็จ", "เรียบร้อย");
    await writeFile(join(path, file), outside);
    await screen.findByText("ไฟล์นี้ถูกแก้จากนอกแอป");
    await user.click(await button("ใช้ของในไฟล์ ทิ้งที่แก้ในแอป"));
    await screen.findByText("เรียบร้อย");
    expect(screen.queryByText("/mine")).toBeNull();
    await add(user, "เปิดหน้า");
    await fill(user, "URL", "/mine");
    await writeFile(join(path, file), text);
    await user.click(await button("เขียนทับด้วยของในแอป"));
    await screen.findByRole("button", { name: "บันทึกแล้ว" });
    expect(await read()).toContain("- goto: /mine");
    expect(await read()).toContain("เรียบร้อย");
  });

  it("explains when the file changes at the moment of saving", async () => {
    const { user, path } = await openEditor();
    await screen.findByText("ซื้อ");
    await add(user, "เปิดหน้า");
    await fill(user, "URL", "/mine");
    const save = await button("บันทึก");
    await writeFile(join(path, file), text.replace("สำเร็จ", "เรียบร้อย"));
    save.click();
    await within(await screen.findByRole("dialog")).findByText(
      "ไฟล์นี้ถูกแก้จากนอกแอป",
    );
  });

  it("marks a test made by AI as reviewed", async () => {
    const { user, read } = await openEditor(
      text.replace("steps:", "needsReview: true\nsteps:"),
    );
    await user.click(await button("ตรวจแล้ว"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "ตรวจแล้ว" })).toBeNull(),
    );
    expect(await read()).toBe(text);
  });
});

it("shows a TypeScript test without letting it be edited", async () => {
  const code =
    'import { test } from "@probevia/test";\ntest("โค้ด", {}, async () => {});\n';
  const path = await shop({ "tests/code.probe.ts": code });
  const { user } = await openApp({ projects: [path] });
  await user.click(await button("โค้ด"));
  await screen.findByText(/แก้ในแอปไม่ได้/);
  expect(document.querySelector("pre")?.textContent).toBe(code);
  expect(screen.queryByRole("group", { name: "เพิ่ม step" })).toBeNull();
});

describe("waiting and checking a downloaded file", () => {
  it("advises waiting for an element and changes the step to do so", async () => {
    const { user, firstStep } = await openEditor(
      "name: ซื้อของ\nsteps:\n  - wait: 3s\n",
    );
    await screen.findByText("รอ element แน่นอนกว่า");
    await user.click(await button("เปลี่ยนเป็นรอ element"));
    expect(screen.queryByText("รอ element แน่นอนกว่า")).toBeNull();
    await fill(user, "ชื่อที่เห็น", "จ่ายเงิน");
    expect(await firstStep()).toEqual({
      wait: { for: { role: "button", name: "จ่ายเงิน" }, state: "visible" },
    });
  });

  it("checks the latest download and adds the step that keeps it", async () => {
    const { user, save } = await openEditor();
    await user.click(await button("เปิดหน้า /"));
    await add(user, "ตรวจไฟล์");
    expect(sentences()[1]).toBe("ตรวจว่าไฟล์ที่ดาวน์โหลดล่าสุดมีอยู่และไม่ว่าง");
    await screen.findByText("ยังไม่มี step เก็บไฟล์ที่ดาวน์โหลดก่อน step นี้");
    await user.click(await button("เพิ่ม step เก็บไฟล์"));
    await fill(user, "ชื่อไฟล์", "report.csv");
    expect(sentences().slice(1, 3)).toEqual([
      "เก็บไฟล์ที่ดาวน์โหลดเป็น report.csv",
      "ตรวจว่าไฟล์ที่ดาวน์โหลดล่าสุดมีอยู่และไม่ว่าง",
    ]);
    await user.click(
      await screen.findByText("ไฟล์ที่ดาวน์โหลดล่าสุด", { exact: false }),
    );
    expect(
      screen.queryByText("ยังไม่มี step เก็บไฟล์ที่ดาวน์โหลดก่อน step นี้"),
    ).toBeNull();
    expect(parseTest(file, await save()).test.steps.slice(1, 3)).toEqual([
      { download: "report.csv" },
      {
        file: {
          path: "${lastDownload}",
          expect: { exists: true, sizeMin: 1 },
        },
      },
    ]);
  });

  it("lets a file be empty", async () => {
    const { user, firstStep } = await openEditor(
      "name: ซื้อของ\nsteps:\n  - file: { path: a.csv, expect: { exists: true, sizeMin: 1 } }\n",
    );
    await user.click(await field("ไฟล์ต้องไม่ว่าง"));
    expect(await firstStep()).toEqual({
      file: { path: "a.csv", expect: { exists: true } },
    });
    await user.click(await field("ไฟล์ต้องไม่ว่าง"));
    await choose(user, "ตรวจไฟล์ไหน", "ที่ดาวน์โหลดล่าสุด");
    expect(await firstStep()).toEqual({
      file: { path: "${lastDownload}", expect: { exists: true, sizeMin: 1 } },
    });
  });
});
