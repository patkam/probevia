// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeFromLink, ThemeScript, ThemeSwitch } from "../src/index";
import { themeKey, themeScript } from "../src/theme";

const labels = {
  toLight: "Switch to light mode",
  toDark: "Switch to dark mode",
};
const root = document.documentElement;
const openPage = (path: string) => {
  history.replaceState(null, "", path);
  delete root.dataset.theme;
  new Function(themeScript)();
};
const toggle = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const system = Object.assign(new EventTarget(), { matches: false });
const useSystem = (dark: boolean) =>
  act(() => {
    system.matches = dark;
    system.dispatchEvent(new Event("change"));
  });
vi.stubGlobal("matchMedia", () => system);

beforeEach(() => {
  localStorage.clear();
  system.matches = false;
  openPage("/th");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("follows the system until a theme is chosen, then remembers it", () => {
  render(<ThemeSwitch labels={labels} />);
  expect(root.dataset.theme).toBeUndefined();
  useSystem(true);
  expect(screen.getByTitle(labels.toLight)).toBeDefined();
  useSystem(false);
  toggle(labels.toDark);
  expect(root.dataset.theme).toBe("dark");
  cleanup();
  openPage("/th/download");
  expect(root.dataset.theme).toBe("dark");
  render(<ThemeSwitch labels={labels} />);
  expect(screen.getByTitle(labels.toLight)).toBeDefined();
});

it("follows the system again when switched back to its mode", () => {
  render(<ThemeSwitch labels={labels} />);
  toggle(labels.toDark);
  toggle(labels.toLight);
  expect(root.dataset.theme).toBe("system");
  useSystem(true);
  toggle(labels.toLight);
  expect(root.dataset.theme).toBe("light");
  expect(localStorage.getItem(themeKey)).toBe("light");
});

it("ignores a theme it does not know", () => {
  localStorage.setItem(themeKey, "pink");
  openPage("/th?theme=blue");
  render(<ThemeFromLink />);
  expect(root.dataset.theme).toBeUndefined();
  expect(location.search).toBe("?theme=blue");
});

it("takes the theme from a link of the other site and cleans the address", () => {
  localStorage.setItem(themeKey, "light");
  openPage("/en/cli?theme=dark&from=web#install");
  expect(root.dataset.theme).toBe("dark");
  render(<ThemeFromLink />);
  expect(localStorage.getItem(themeKey)).toBe("dark");
  expect(location.pathname + location.search + location.hash).toBe(
    "/en/cli?from=web#install",
  );
});

it("sends the chosen theme along with links to the other site only", () => {
  const { unmount } = render(
    <>
      <ThemeFromLink />
      <a href="https://docs.test/th?lang=th#top">
        <b>Docs</b>
      </a>
      <a href="https://github.test/">GitHub</a>
      <p>Text</p>
    </>,
  );
  const docs = screen.getByRole<HTMLAnchorElement>("link", { name: "Docs" });
  const other = screen.getByRole<HTMLAnchorElement>("link", { name: "GitHub" });
  fireEvent.contextMenu(screen.getByText("Docs"));
  expect(docs.href).toBe("https://docs.test/th?lang=th#top");
  root.dataset.theme = "dark";
  fireEvent.contextMenu(screen.getByText("Docs"));
  fireEvent.contextMenu(other);
  fireEvent.contextMenu(screen.getByText("Text"));
  expect(docs.href).toBe("https://docs.test/th?lang=th&theme=dark#top");
  expect(other.href).toBe("https://github.test/");
  unmount();
});

it("works when the browser blocks storage", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  openPage("/th?theme=light");
  expect(root.dataset.theme).toBe("light");
  render(<ThemeSwitch labels={labels} />);
  toggle(labels.toDark);
  expect(root.dataset.theme).toBe("dark");
});

it("puts the script in the page as it is written", () => {
  const { container } = render(<ThemeScript />);
  expect(container.querySelector("script")?.textContent).toBe(themeScript);
});
