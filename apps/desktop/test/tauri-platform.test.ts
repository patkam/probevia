// @vitest-environment jsdom
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import { tauriPlatform } from "../src/app/tauri-platform.js";

afterEach(clearMocks);

it("asks the app shell for everything outside the page", async () => {
  const asked: [string, unknown][] = [];
  const answers: Record<string, unknown> = {
    engine_connection: { port: 1, token: "t" },
    "plugin:store|load": 7,
    "plugin:store|get": [{ projects: [] }, true],
    "plugin:dialog|open": null,
  };
  mockWindows("main");
  mockIPC((command, args) => {
    asked.push([command, args]);
    return answers[command];
  });
  const platform = tauriPlatform();
  expect(await platform.connectEngine()).toEqual({ port: 1, token: "t" });
  expect(await platform.loadState()).toEqual({ projects: [] });
  await platform.saveState({ projects: [1] });
  expect(await platform.pickFolder("Folder")).toBeUndefined();
  expect(await platform.pickCsvFile("CSV")).toBeUndefined();
  await platform.showInFolder("/a");
  await platform.openReport("/a/report.html");
  await platform.setTitle("Probevia");
  await platform.setTheme("dark");
  await platform.setTheme("system");
  const commands = asked.map(([command]) => command);
  expect(commands).toContain("plugin:store|save");
  expect(commands).toContain("plugin:window|set_title");
  const themes = asked
    .filter(([command]) => command === "plugin:window|set_theme")
    .map(([, args]) => (args as { value: unknown }).value);
  expect(themes).toEqual(["dark", null]);
  expect(asked).toContainEqual(["show_project", { path: "/a" }]);
  expect(asked).toContainEqual(["open_report", { path: "/a/report.html" }]);
});
