// @vitest-environment jsdom
import { join } from "node:path";
import { locales } from "@probevia/ui/lib/locale";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsNav, DocsSelect } from "../src/components/DocsNav";
import { DocsShell } from "../src/components/DocsShell";
import { DocLocale, mdxComponents, textOf } from "../src/components/mdx";
import { content } from "../src/content";
import { docIds } from "../src/pages";
import { searchEntries } from "../src/search";
import { readSource } from "../src/source";
import "../src/fonts";

afterEach(cleanup);

const folder = join(import.meta.dirname, "..", "content");
const entries = searchEntries("th", (id) => readSource("th", id, folder));

describe("MDX pages", () => {
  it.each(
    locales.flatMap((locale) => docIds.map((id) => [locale, id] as const)),
  )("หน้า %s/%s render ได้และ code block มีปุ่มคัดลอก", async (locale, id) => {
    const { default: Content } = await content[locale][id]();
    const { container } = render(
      <DocLocale locale={locale}>
        <Content components={mdxComponents} />
      </DocLocale>,
    );
    expect(container.textContent?.trim().length).toBeGreaterThan(40);
    const blocks = container.querySelectorAll("pre");
    expect(container.querySelectorAll(".copy .cb")).toHaveLength(blocks.length);
    expect(container.textContent).not.toContain("undefined");
  });

  it("ภาพวาด เคล็ดลับ และลิงก์ไปเว็บหลักใช้ภาษาของหน้า", async () => {
    const { default: Content } = await content.en["quick-start"]();
    const { container } = render(
      <DocLocale locale="en">
        <Content components={mdxComponents} />
      </DocLocale>,
    );
    expect(container.querySelectorAll("figure")).toHaveLength(4);
    expect(screen.getByText("Tip:")).toBeTruthy();
    expect(screen.getByText("Download").getAttribute("href")).toMatch(
      /\/en\/download\/$/,
    );
  });

  it("ดึงข้อความจาก element ซ้อนกัน", () => {
    expect(textOf(["a", 1, null, true, <b key="b">c</b>, {} as never])).toBe(
      "a1c",
    );
  });
});

describe("DocsNav", () => {
  it("ค้นหาแล้วแสดงหน้าที่ตรง หรือบอกว่าไม่พบ", () => {
    render(<DocsNav locale="th" current="cli" entries={entries} />);
    expect(screen.getByText("ติดตั้งและใช้ CLI").getAttribute("aria-current")).toBe(
      "page",
    );
    const box = screen.getByLabelText("ค้นหาใน docs");
    fireEvent.change(box, { target: { value: "allowlist" } });
    expect(screen.getByRole("status").textContent).toContain("MCP");
    fireEvent.change(box, { target: { value: "ไม่มีคำนี้แน่นอน" } });
    expect(screen.getByText("ไม่พบหน้าที่ตรงกับคำค้น")).toBeTruthy();
    fireEvent.change(box, { target: { value: "" } });
    expect(screen.getByText("สำหรับนักพัฒนา")).toBeTruthy();
  });

  it("dropdown บนมือถือพาไปหน้าที่เลือก", () => {
    const go = vi.fn();
    render(<DocsSelect locale="th" entries={entries} go={go} />);
    const select = screen.getByLabelText("ไปที่หน้า");
    fireEvent.change(select, { target: { value: "faq" } });
    expect(go).toHaveBeenCalledWith("/th/faq/");
    fireEvent.change(select, { target: { value: "" } });
    expect(go).toHaveBeenLastCalledWith("/th/");
  });

  it("dropdown ค่าเริ่มต้นเปลี่ยนหน้าด้วย location.assign", () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      assign,
    });
    render(<DocsSelect locale="en" current="ci" entries={entries} />);
    fireEvent.change(screen.getByLabelText("Go to page"), {
      target: { value: "cli" },
    });
    expect(assign).toHaveBeenCalledWith("/en/cli/");
    vi.restoreAllMocks();
  });
});

describe("DocsShell", () => {
  it("มี header ของ docs, เมนูข้าง และ footer", () => {
    vi.spyOn(process, "cwd").mockReturnValue(join(folder, ".."));
    render(
      <DocsShell locale="en" current="mcp">
        <p>body</p>
      </DocsShell>,
    );
    expect(screen.getAllByText("Docs")[0]?.getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByText("EN").getAttribute("href")).toBe("/en/mcp/");
    expect(screen.getByText("body")).toBeTruthy();
    vi.restoreAllMocks();
  });
});
