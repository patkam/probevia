// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  type Draft,
  draftFrom,
  isUnsaved,
  redone,
  remembered,
  savedDraft,
  typedField,
  undone,
  withSteps,
} from "../src/app/draft-model.js";
import { historyKey } from "../src/features/editor/undo.js";
import { button, nav, openApp, shop } from "./open-app.js";

const file = "tests/buy.probe.yaml";
const text = `name: ซื้อของ
steps:
  # เปิดร้านก่อน
  - goto: "/"   # หน้าแรก

  - type:
      into: { label: 'คำค้น' }
      text: 'หมวก' # คำที่ขายดี
  - click: { role: button, name: ซื้อ }
`;

async function openEditor() {
  const path = await shop({ [file]: text });
  const app = await openApp({ projects: [path] });
  const { user } = app;
  await user.click(await button("เปิด ซื้อของ"));
  await button("เลื่อน step 1 ลง");
  const read = () => readFile(join(path, file), "utf8");
  const save = async () => {
    await user.click(await button("บันทึก"));
    await screen.findByRole("button", { name: "บันทึกแล้ว" });
    return read();
  };
  return { ...app, path, read, save };
}

const named = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const isDisabled = (name: string) => named(name).disabled;

const rowsOf = (height: number) =>
  vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: Element) {
      const rows = [...document.querySelectorAll("li")];
      const index = rows.findIndex((row) => row.contains(this));
      return new DOMRect(0, Math.max(index, 0) * height, 300, height);
    });

describe("undo in the step editor", () => {
  it("puts back every kind of change letter by letter", async () => {
    const { user, save } = await openEditor();
    expect(isDisabled("ย้อนกลับ")).toBe(true);
    expect(isDisabled("ทำซ้ำ")).toBe(true);
    const changes: (() => Promise<unknown>)[] = [
      () => user.click(named("ลบ step 1")),
      () => user.click(named("เลื่อน step 1 ลง")),
      () => user.click(screen.getByLabelText("ใช้งาน step 2")),
      async () => {
        await user.click(named("รอ"));
        await user.click(
          await screen.findByRole("menuitem", { name: "รอตามเวลา" }),
        );
      },
      async () => {
        await user.click(named("พิมพ์ หมวก ในช่อง คำค้น"));
        await user.type(await screen.findByLabelText("ข้อความที่พิมพ์"), "แดง");
      },
      async () => {
        const measure = rowsOf(40);
        named("ลาก step 1").focus();
        await user.keyboard(" ");
        await screen.findByText("step 1 อยู่ที่ตำแหน่ง 1");
        await user.keyboard("{ArrowDown}");
        await screen.findByText("step 1 อยู่ที่ตำแหน่ง 2");
        await user.keyboard(" ");
        await screen.findByText("วาง step 1 ที่ตำแหน่ง 2 แล้ว");
        measure.mockRestore();
      },
    ];
    for (const change of changes) {
      await change();
      const changed = await save();
      expect(changed).not.toBe(text);
      await user.click(await button("ย้อนกลับ"));
      expect(await save()).toBe(text);
      await user.click(await button("ทำซ้ำ"));
      expect(await save()).toBe(changed);
      await user.click(await button("ย้อนกลับ"));
      expect(await save()).toBe(text);
    }
    expect(isDisabled("ย้อนกลับ")).toBe(true);
  });

  it("counts typing without a break as one change", async () => {
    const { user } = await openEditor();
    await user.click(named("เปิดหน้า /"));
    const field = await screen.findByLabelText<HTMLInputElement>("URL");
    await user.type(field, "cart");
    await user.click(named("คลิกปุ่ม ซื้อ"));
    await user.click(named("เปิดหน้า /cart"));
    await user.type(await screen.findByLabelText("URL"), "/me");
    screen.getByText("ยังไม่บันทึก");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await screen.findByRole("button", { name: "เปิดหน้า /cart" });
    fireEvent.keyDown(document.body, { key: "ผ", code: "KeyZ", ctrlKey: true });
    await screen.findByRole("button", { name: "เปิดหน้า /" });
    expect(screen.queryByText("ยังไม่บันทึก")).toBeNull();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    await screen.findByRole("button", { name: "เปิดหน้า /cart" });
    expect(isDisabled("ทำซ้ำ")).toBe(false);
  });

  it("keeps the history on other pages and drops redo after a change", async () => {
    const { user } = await openEditor();
    await user.click(named("ลบ step 3"));
    await user.click(nav("ตั้งค่า"));
    await user.click(nav("เทสต์ทั้งหมด"));
    await user.click(await button("เปิด ซื้อของ"));
    await user.click(await button("ย้อนกลับ"));
    await button("ลบ step 3");
    await user.click(named("ลบ step 1"));
    expect(isDisabled("ทำซ้ำ")).toBe(true);
  });

  it("leaves the keys of an open dialog alone", async () => {
    const { user } = await openEditor();
    await user.click(await button("แก้ชื่อเทสต์ tag และชุด"));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getAllByRole("textbox")[0] as HTMLElement;
    expect(fireEvent.keyDown(field, { key: "z", ctrlKey: true })).toBe(true);
  });

  it("shows the keys of a Mac", async () => {
    const platform = vi
      .spyOn(navigator, "platform", "get")
      .mockReturnValue("MacIntel");
    await openEditor();
    await waitFor(() => expect(named("ย้อนกลับ").title).toBe("⌘Z"));
    expect(named("ทำซ้ำ").title).toBe("⇧⌘Z");
    platform.mockRestore();
  });
});

describe("history keys", () => {
  const press = (key: string, held: string, code = "") => ({
    key,
    code,
    ctrlKey: held.includes("ctrl"),
    metaKey: held.includes("meta"),
    shiftKey: held.includes("shift"),
    altKey: held.includes("alt"),
  });

  it.each([
    [press("z", "ctrl"), false, "undo"],
    [press("y", "ctrl"), false, "redo"],
    [press("Z", "ctrl shift"), false, "redo"],
    [press("ผ", "ctrl", "KeyZ"), false, "undo"],
    [press("ั", "ctrl", "KeyY"), false, "redo"],
    [press("z", "meta"), true, "undo"],
    [press("Z", "meta shift"), true, "redo"],
    [press("y", "meta"), true, undefined],
    [press("z", "ctrl"), true, undefined],
    [press("z", "meta"), false, undefined],
    [press("z", "ctrl alt"), false, undefined],
    [press("w", "ctrl", "KeyZ"), false, undefined],
    [press("z", ""), false, undefined],
  ])("reads %o", (pressed, mac, wanted) => {
    expect(historyKey(pressed, mac)).toBe(wanted);
  });
});

describe("the history of a draft", () => {
  const opened = {
    file,
    name: "a",
    version: "1",
    text: "one",
    steps: [{ phase: "steps" as const, step: { goto: "/" } }],
  };
  const added = (draft: Draft, url: string) =>
    remembered(draft, withSteps(draft, [{ goto: url }]));

  it("remembers at least 50 changes", () => {
    let draft = draftFrom(opened);
    for (let index = 0; index < 150; index += 1) {
      draft = added(draft, `/${index}`);
    }
    for (let index = 0; index < 50; index += 1) draft = undone(draft);
    expect(draft.steps).toHaveLength(101);
    expect(draft.past.length).toBeGreaterThanOrEqual(50);
  });

  it("does nothing at both ends", () => {
    const draft = draftFrom(opened);
    expect(undone(draft)).toBe(draft);
    expect(redone(draft)).toBe(draft);
  });

  it("still undoes what was done before a save", () => {
    const changed = added(draftFrom(opened), "/a");
    const saved = savedDraft(changed, changed, { version: "2", text: "two" });
    expect(isUnsaved(saved)).toBe(false);
    const back = undone(saved);
    expect(isUnsaved(back)).toBe(true);
    expect(back.steps).toHaveLength(1);
    expect(isUnsaved(redone(back))).toBe(false);
  });

  it.each([
    [{ goto: "/a" }, { goto: "/ab" }, ".goto"],
    [{ goto: "/ab" }, { goto: "/a" }, ".goto"],
    [{ goto: "/a" }, { goto: "/pasted" }, undefined],
    [{ goto: "/a" }, { goto: "/a", timeout: "5" }, ".timeout"],
    [{ a: ["x"] }, { a: ["x", "y"] }, ".a"],
    [{ goto: "/a" }, { goto: "/a" }, undefined],
    [{ a: "1", b: "1" }, { a: "2", b: "2" }, undefined],
    [{ a: null }, { a: "nulls" }, ".a"],
  ])("tells typing in %j to %j", (former, next, field) => {
    expect(typedField(former, next)).toBe(field);
  });
});
