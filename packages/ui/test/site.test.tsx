// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CodeBlock, LinkButton, SiteFooter, SiteHeader } from "../src/index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const clipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });

it("copies the code, says so and goes back to the first label", async () => {
  vi.useFakeTimers();
  const write = vi.fn(async () => {});
  clipboard(write);
  render(
    <CodeBlock
      code="probevia run"
      title="Terminal"
      copyLabel="Copy"
      copiedLabel="Copied"
    />,
  );
  await act(async () => fireEvent.click(screen.getByRole("button")));
  expect(write).toHaveBeenCalledWith("probevia run");
  expect(screen.getByRole("button").textContent).toBe("Copied");
  act(() => vi.advanceTimersByTime(2000));
  expect(screen.getByRole("button").textContent).toBe("Copy");
});

it("does not claim a copy that failed", async () => {
  clipboard(() => Promise.reject(new Error("denied")));
  render(<CodeBlock code="x" copyLabel="Copy" copiedLabel="Copied" />);
  await act(async () => fireEvent.click(screen.getByRole("button")));
  expect(screen.getByRole("button").textContent).toBe("Copy");
});

it("opens and closes the menu on a small screen", () => {
  render(
    <SiteHeader
      home="/th"
      links={[
        { label: "Docs", href: "/docs", current: true },
        { label: "Download", href: "/download" },
      ]}
      language="th"
      path="/th"
      labels={{
        menu: "Menu",
        language: "Language",
        home: "Home",
        skip: "Skip",
      }}
      themeLabels={{
        label: "Theme",
        system: "System",
        light: "Light",
        dark: "Dark",
      }}
    />,
  );
  const button = screen.getByRole("button", { name: "Menu" });
  const menu = screen.getByRole("navigation", { name: "Menu" });
  expect(menu.className).toContain("hidden");
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(menu.className).not.toContain("hidden");
  fireEvent.click(button);
  expect(menu.className).toContain("hidden");
  expect(
    screen.getByRole("link", { name: "Docs" }).getAttribute("aria-current"),
  ).toBe("page");
});

it("lists the footer links in columns", () => {
  render(
    <SiteFooter
      tagline="Web testing"
      license="MIT"
      columns={[{ title: "Learn", links: [{ label: "CLI", href: "/cli" }] }]}
    />,
  );
  const column = screen.getByRole("navigation", { name: "Learn" });
  expect(column.querySelector("a")?.getAttribute("href")).toBe("/cli");
});

it("lets a button change its look", () => {
  render(
    <LinkButton href="/x" variant="outline" className="px-9">
      Go
    </LinkButton>,
  );
  const { className } = screen.getByRole("link", { name: "Go" });
  expect(className).toContain("bg-background");
  expect(className).toContain("px-9");
  expect(className).not.toContain("px-4.5");
});
