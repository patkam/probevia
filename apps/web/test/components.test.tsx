// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DownloadCards } from "../src/components/DownloadCards";
import { demoFrames, HeroDemo } from "../src/components/HeroDemo";
import { Markdown, parseBlocks } from "../src/components/Markdown";
import { OsName } from "../src/components/OsName";
import { Shell } from "../src/components/Shell";
import { messages } from "../src/messages";
import { localeOf, staticLocales } from "../src/params";
import { pickDownloads } from "../src/releases";
import { sampleReleases } from "../src/sample-releases";
import "../src/fonts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function onMac() {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
}

describe("Markdown", () => {
  it("แปลงหัวข้อ รายการ ย่อหน้า และ inline", () => {
    const source =
      "### New\n- one `code`\n  continued\n* two **bold**\n\nText [link](https://x.dev) and\nmore\n- after";
    expect(parseBlocks(source).map((block) => block.type)).toEqual([
      "heading",
      "list",
      "paragraph",
      "list",
    ]);
    const { container } = render(<Markdown source={source} />);
    expect(container.querySelector("h3")?.textContent).toBe("New");
    expect(container.querySelector("li code")?.textContent).toBe("code");
    expect(container.querySelector("li")?.textContent).toContain("continued");
    expect(container.querySelector("b")?.textContent).toBe("bold");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "https://x.dev",
    );
    expect(container.querySelector("p")?.textContent).toBe(
      "Text link and more",
    );
  });
});

describe("HeroDemo", () => {
  it("อัดทีละ step แล้ว run จนผ่าน", () => {
    vi.useFakeTimers();
    const { container } = render(<HeroDemo locale="en" />);
    expect(screen.getByText("Recording")).toBeTruthy();
    expect(container.querySelectorAll(".st")).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(container.querySelectorAll(".st.new")).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(screen.getByText("Running")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText("Passed")).toBeTruthy();
    expect(screen.getByText("5 of 5 steps passed in 3.4 s")).toBeTruthy();
    fireEvent.click(screen.getByText("Play again"));
    expect(screen.getByText("Recording")).toBeTruthy();
  });

  it("ข้ามภาพเคลื่อนไหวเมื่อผู้ใช้ขอลดการเคลื่อนไหว", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
    } as MediaQueryList);
    render(<HeroDemo locale="th" />);
    expect(screen.getByText("ผ่าน")).toBeTruthy();
  });

  it("ลำดับ frame จบที่ทุก step ผ่าน", () => {
    const frames = demoFrames(3);
    const last = frames.at(-1)?.frame;
    expect(last).toEqual({
      phase: "done",
      shown: 3,
      states: ["ok", "ok", "ok"],
    });
    const times = frames.map((item) => item.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});

describe("DownloadCards", () => {
  const downloads = pickDownloads([...(sampleReleases()[0]?.assets ?? [])]);

  it("Windows ขึ้นก่อนบน Windows", () => {
    const { container } = render(
      <DownloadCards
        downloads={downloads}
        text={messages.en.download}
        locale="en"
      />,
    );
    const cards = container.querySelectorAll(".os");
    expect(cards[0]?.getAttribute("data-os")).toBe("win");
    expect(cards[0]?.className).toBe("os me");
    expect(screen.getByText("Installer (.msi)")).toBeTruthy();
    expect(screen.getAllByText("Download")[0]?.getAttribute("href")).toContain(
      "github.com",
    );
  });

  it("macOS ขึ้นก่อนบน Mac และบอกเมื่อยังไม่มีไฟล์", () => {
    onMac();
    const { container } = render(
      <DownloadCards
        downloads={{
          win: [],
          mac: [
            {
              kind: "arm",
              asset: { name: "a.dmg", url: "u", size: 1, sha256: "ff00" },
            },
          ],
        }}
        text={messages.th.download}
        locale="th"
      />,
    );
    const cards = container.querySelectorAll(".os");
    expect(cards[0]?.getAttribute("data-os")).toBe("mac");
    expect(screen.getByText("SHA-256 ff00")).toBeTruthy();
    expect(screen.getByText(messages.th.download.notYet)).toBeTruthy();
    expect(screen.getByText(messages.th.download.macNote)).toBeTruthy();
  });
});

describe("Shell", () => {
  it("มี header, เนื้อหา และ footer", () => {
    onMac();
    render(
      <Shell locale="th" page="home">
        <p>
          ดาวน์โหลดสำหรับ <OsName />
        </p>
      </Shell>,
    );
    expect(screen.getByRole("main").id).toBe("content");
    expect(screen.getByText(/macOS/)).toBeTruthy();
    expect(screen.getByText("หน้าแรก").getAttribute("aria-current")).toBe(
      "page",
    );
  });
});

describe("params", () => {
  it("สร้างหน้าของทั้งสองภาษาและไม่รับภาษาอื่น", async () => {
    expect(staticLocales()).toEqual([{ locale: "th" }, { locale: "en" }]);
    expect(await localeOf({ params: Promise.resolve({ locale: "en" }) })).toBe(
      "en",
    );
    await expect(
      localeOf({ params: Promise.resolve({ locale: "fr" }) }),
    ).rejects.toThrow();
  });
});
