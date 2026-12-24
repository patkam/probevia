// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppFigure, figureKinds } from "../src/AppFigure";
import { Chip, StepList } from "../src/AppWindow";
import { appText } from "../src/app-text";
import { CodeBlock } from "../src/CodeBlock";
import { CopyButton } from "../src/CopyButton";
import { LanguageRedirect } from "../src/LanguageRedirect";
import { LogoMark } from "../src/Logo";
import { languageKey } from "../src/locale";
import { SiteFooter } from "../src/SiteFooter";
import { SiteHeader } from "../src/SiteHeader";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

const links = {
  home: "/th/",
  docs: "http://docs/th/",
  download: "/th/download/",
  changelog: "/th/changelog/",
};

describe("SiteHeader", () => {
  it("บอกหน้าปัจจุบันและเปิดปิดเมนูบนมือถือ", () => {
    render(
      <SiteHeader
        locale="th"
        current="download"
        links={links}
        languageLinks={{ th: "/th/download/", en: "/en/download/" }}
      />,
    );
    expect(screen.getByText("Download").getAttribute("aria-current")).toBe(
      "page",
    );
    const menu = screen.getByRole("button", { name: "เมนู" });
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(menu);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("site-nav")?.className).toContain("open");
    fireEvent.click(menu);
    expect(menu.getAttribute("aria-expanded")).toBe("false");
  });

  it("จำภาษาที่เลือกไว้", () => {
    render(
      <SiteHeader
        locale="en"
        links={links}
        languageLinks={{ th: "/th/", en: "/en/" }}
      />,
    );
    const english = screen.getByText("EN");
    expect(english.getAttribute("aria-current")).toBe("true");
    english.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(english);
    expect(localStorage.getItem(languageKey)).toBe("en");
    expect(screen.getByText("Skip to content").getAttribute("href")).toBe(
      "#content",
    );
  });
});

describe("SiteFooter", () => {
  it("มีลิงก์ไป docs, GitHub และ license", () => {
    render(
      <SiteFooter
        locale="en"
        links={{
          download: "/en/download/",
          changelog: "/en/changelog/",
          quickStart: "q",
          cli: "c",
          mcp: "m",
        }}
      />,
    );
    expect(screen.getByText("MIT license").getAttribute("href")).toContain(
      "/LICENSE",
    );
    expect(screen.getByText("Quick start").getAttribute("href")).toBe("q");
    expect(screen.getByText("GitHub Discussions")).toBeTruthy();
  });
});

describe("CopyButton", () => {
  it("คัดลอกแล้วบอกผล แล้วกลับเป็นปุ่มเดิม", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CopyButton text="npm i" label="Copy" doneLabel="Copied" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });
    expect(writeText).toHaveBeenCalledWith("npm i");
    expect(screen.getByRole("button").textContent).toBe("Copied");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button").textContent).toBe("Copy");
  });

  it("ไม่บอกว่าคัดลอกแล้วถ้าคัดลอกไม่ได้", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: () => Promise.reject(new Error("no")) },
    });
    render(<CodeBlock code="probevia run" locale="th" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });
    expect(screen.getByRole("button").textContent).toBe("คัดลอก");
    expect(screen.getByText("probevia run").tagName).toBe("CODE");
  });
});

describe("LanguageRedirect", () => {
  it("พาไปภาษาที่เคยเลือก", () => {
    localStorage.setItem(languageKey, "en");
    const go = vi.fn();
    render(<LanguageRedirect go={go} />);
    expect(go).toHaveBeenCalledWith("/en/");
    expect(screen.getByText("ภาษาไทย").getAttribute("href")).toBe("/th/");
  });

  it("ใช้ภาษาของ browser ครั้งแรก", () => {
    const go = vi.fn();
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["th-TH"]);
    render(<LanguageRedirect go={go} />);
    expect(go).toHaveBeenCalledWith("/th/");
  });

  it("ค่าเริ่มต้นเปลี่ยนหน้าด้วย location.replace", () => {
    const replace = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      replace,
    });
    render(<LanguageRedirect />);
    expect(replace).toHaveBeenCalled();
  });
});

describe("drawn app", () => {
  it.each(
    figureKinds.flatMap((kind) => [
      [kind, "th"],
      [kind, "en"],
    ]) as [(typeof figureKinds)[number], "th" | "en"][],
  )("วาด %s เป็นภาษา %s พร้อมคำบรรยาย", (kind, locale) => {
    const { container } = render(<AppFigure kind={kind} locale={locale} />);
    const caption = container.querySelector("figcaption")?.textContent;
    expect(caption).toBeTruthy();
    expect(
      container.querySelector('[role="img"]')?.getAttribute("aria-label"),
    ).toBe(caption);
  });

  it("ไฮไลต์ step ที่เลือกและแสดง chip ทุกแบบ", () => {
    const { container } = render(
      <>
        <StepList steps={appText.en.steps} selected={1} state="ok" />
        <Chip kind="rec">rec</Chip>
        <Chip>plain</Chip>
        <LogoMark size={20} />
      </>,
    );
    const rows = container.querySelectorAll(".st.ok");
    expect(rows).toHaveLength(5);
    expect((rows[1] as HTMLElement).style.background).toContain("blue-soft");
    expect(screen.getByText("rec").className).toBe("chip rec");
    expect(screen.getByText("plain").className).toBe("chip");
  });

  it("ข้อความของแอปมีครบทั้งสองภาษา", () => {
    const shape = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.length
        : typeof value === "object" && value
          ? Object.fromEntries(
              Object.entries(value).map(([key, inner]) => [key, shape(inner)]),
            )
          : typeof value;
    expect(shape(appText.en)).toEqual(shape(appText.th));
  });
});
