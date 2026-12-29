// @vitest-environment jsdom
import { act, cleanup, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { Platform } from "../src/app/platform.js";
import { startApp } from "../src/app/start.js";
import { nav, openApp } from "./open-app.js";

const root = document.documentElement;

it("changes the colours of the page and the window, and remembers them", async () => {
  const { user, calls } = await openApp();
  await user.click(nav("ตั้งค่า"));
  const group = await screen.findByRole("group", { name: "โหมดสี" });
  const option = (name: string) => within(group).getByRole("button", { name });
  expect(option("ตามระบบ").getAttribute("aria-pressed")).toBe("true");
  await user.click(option("มืด"));
  expect(option("มืด").getAttribute("aria-pressed")).toBe("true");
  expect(root.dataset.theme).toBe("dark");
  expect(calls.theme).toBe("dark");
  expect(calls.saved).toMatchObject({ theme: "dark" });
  await user.click(option("ตามระบบ"));
  expect(root.dataset.theme).toBe("system");
  expect(calls.theme).toBe("system");
});

it("switches between light and dark with the button in the menu", async () => {
  const { user, calls } = await openApp();
  await user.click(nav("เปลี่ยนเป็นโหมดมืด"));
  expect(root.dataset.theme).toBe("dark");
  expect(calls.saved).toMatchObject({ theme: "dark" });
  await user.click(nav("เปลี่ยนเป็นโหมดสว่าง"));
  expect(root.dataset.theme).toBe("light");
  expect(calls.theme).toBe("light");
});

it.each([
  ["the saved colours", { projects: [], environments: {}, theme: "light" }],
  ["the colours of the system", undefined],
])("starts with %s, even when the window refuses", async (_, state) => {
  const asked: string[] = [];
  const place = document.body.appendChild(document.createElement("div"));
  const never = () => new Promise<never>(() => {});
  const platform: Platform = {
    connectEngine: never,
    loadState: async () => state,
    saveState: async () => {},
    pickFolder: never,
    pickCsvFile: never,
    pickTestFiles: async () => [],
    onFileDrop: () => () => {},
    pickSaveFile: never,
    showInFolder: never,
    openReport: never,
    readMockviaToken: async () => null,
    saveMockviaToken: never,
    deleteMockviaToken: never,
    setTitle: async () => {},
    setTheme: async (theme) => {
      asked.push(theme);
      throw new Error("refused");
    },
    appVersion: never,
    findUpdate: never,
    installUpdate: never,
  };
  await act(() => startApp(platform, place));
  const theme = state?.theme ?? "system";
  expect(asked).toEqual([theme]);
  expect(root.dataset.theme).toBe(theme);
  cleanup();
  place.remove();
});
