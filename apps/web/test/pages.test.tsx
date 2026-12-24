// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Language } from "@probevia/ui";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChangelogPage } from "../src/components/changelog-page";
import { DownloadPage } from "../src/components/download-page";
import { HomePage } from "../src/components/home-page";
import { messagesOf } from "../src/messages";
import type { Release } from "../src/releases";
import { systemOf } from "../src/system";

const agents = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605",
  linux: "Mozilla/5.0 (X11; Linux x86_64) Chrome/150",
};

const release: Release = {
  version: "0.1.0",
  date: "2027-01-02T03:00:00Z",
  url: "https://example.test/v0.1.0",
  notes: { th: "## ใหม่\n\n- รุ่นแรก", en: "## New\n\n- First version" },
  files: [
    {
      kind: "msi",
      name: "p.msi",
      url: "https://example.test/p.msi",
      size: 78_527_170,
      sha256: "abc123",
    },
    {
      kind: "dmgArm",
      name: "arm.dmg",
      url: "https://example.test/arm.dmg",
      size: 80_000_000,
    },
  ],
};

let calm = true;

beforeEach(() => {
  calm = true;
  vi.stubGlobal("matchMedia", () => ({
    matches: calm,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function use(system: keyof typeof agents) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agents[system]);
  Object.defineProperty(navigator, "maxTouchPoints", {
    configurable: true,
    value: 0,
  });
}

const show = (page: ReactNode, language: Language = "en") =>
  render(
    <NextIntlClientProvider
      locale={language}
      messages={messagesOf(language)}
      onError={(error) => {
        throw error;
      }}
    >
      {page}
    </NextIntlClientProvider>,
  );

it("tells the systems apart, with an iPad as neither", () => {
  const maxTouchPoints = 0;
  expect(systemOf({ userAgent: agents.windows, maxTouchPoints })).toBe(
    "windows",
  );
  expect(systemOf({ userAgent: agents.mac, maxTouchPoints })).toBe("mac");
  expect(systemOf({ userAgent: agents.mac, maxTouchPoints: 5 })).toBe("other");
  expect(systemOf({ userAgent: agents.linux, maxTouchPoints })).toBe("other");
});

it.each(["windows", "mac", "linux"] as const)(
  "names the main button for %s",
  (system) => {
    use(system);
    show(<HomePage />);
    const { systems } = messagesOf("en");
    const label = systems[system === "linux" ? "other" : system];
    const buttons = within(screen.getByRole("main")).getAllByRole("link", {
      name: label,
    });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.getAttribute("href")).toBe("/en/download");
    }
  },
);

it.each(["th", "en"] as const)("shows the home page in %s", (language) => {
  const { container } = show(<HomePage />, language);
  const files = [...container.querySelectorAll("video, img")].flatMap(
    (element) => [element.getAttribute("src"), element.getAttribute("poster")],
  );
  for (const file of files.filter((name) => name !== null)) {
    expect(file).toContain(`-${language}.`);
    expect(existsSync(join(process.cwd(), "public", file))).toBe(true);
  }
  const other = language === "th" ? "EN English" : "ไทย";
  expect(screen.getByRole("link", { name: other })).toBeDefined();
  expect(
    within(screen.getByRole("main"))
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.startsWith("http://localhost:3001"))
      .every((href) => href?.endsWith(`?lang=${language}`)),
  ).toBe(true);
});

it("plays the recorder demo and can play it again", () => {
  calm = false;
  vi.useFakeTimers();
  show(<HomePage />);
  const { demo } = messagesOf("en");
  expect(screen.getByText(demo.recording)).toBeDefined();
  const wait = (times: number) => {
    for (let time = 0; time < times; time += 1) {
      act(() => vi.advanceTimersByTime(750));
    }
  };
  wait(6);
  expect(screen.getByText(demo.running)).toBeDefined();
  wait(6);
  expect(screen.getByText(demo.passed)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: demo.again }));
  expect(screen.getByText(demo.recording)).toBeDefined();
});

it("shows the finished demo to people who want less motion", () => {
  show(<HomePage />);
  expect(screen.getByText(messagesOf("en").demo.passed)).toBeDefined();
});

it("says so when there is no release yet", () => {
  use("windows");
  show(<DownloadPage />);
  const { download } = messagesOf("en");
  expect(screen.getByText(download.noRelease)).toBeDefined();
  expect(screen.getByText(download.noWindows)).toBeDefined();
  expect(screen.getByText(download.noMac)).toBeDefined();
  expect(document.body.innerHTML).not.toContain(".msi");
});

it("offers the files of the newest release, yours first", () => {
  use("mac");
  show(<DownloadPage release={release} />, "th");
  const { download } = messagesOf("th");
  const cards = screen
    .getAllByRole("region")
    .map((card) => card.getAttribute("aria-label"));
  expect(cards).toEqual([download.mac, download.windows]);
  const links = [...document.querySelectorAll("a")].map((a) => a.href);
  expect(links).toContain("https://example.test/p.msi");
  expect(links).toContain("https://example.test/arm.dmg");
  expect(screen.getByText("SHA-256 abc123")).toBeDefined();
  expect(document.body.textContent).toContain("74.9");
  expect(document.body.textContent).toContain("0.1.0");
  expect(document.body.textContent).toContain("2027");
});

it("says how to choose between the files for a Mac", () => {
  use("mac");
  const { download } = messagesOf("en");
  const { unmount } = show(<DownloadPage release={release} />);
  expect(screen.queryByText(download.chooseChip)).toBeNull();
  unmount();
  const intel = {
    kind: "dmgIntel" as const,
    name: "x64.dmg",
    url: "https://example.test/x64.dmg",
    size: 80_000_000,
  };
  show(
    <DownloadPage release={{ ...release, files: [...release.files, intel] }} />,
  );
  expect(screen.getByText(download.chooseChip)).toBeDefined();
  const [arm, x64] = ["arm.dmg", "x64.dmg"].map(
    (name) => document.querySelector(`a[href$="${name}"]`)?.className,
  );
  expect(arm).toBe(x64);
});

it("shows release notes in the language of the page", () => {
  const { unmount } = show(<ChangelogPage releases={[release]} />, "th");
  expect(screen.getByRole("heading", { name: "ใหม่", level: 3 })).toBeDefined();
  expect(screen.getByText(messagesOf("th").changelog.newest)).toBeDefined();
  unmount();
  const older = { ...release, version: "0.0.9" };
  show(<ChangelogPage releases={[release, older]} />);
  expect(screen.getAllByText("First version")).toHaveLength(2);
  expect(screen.getAllByText(messagesOf("en").changelog.newest)).toHaveLength(
    1,
  );
});

it("has an empty changelog before the first release", () => {
  show(<ChangelogPage releases={[]} />);
  expect(screen.getByText(messagesOf("en").changelog.none)).toBeDefined();
});
