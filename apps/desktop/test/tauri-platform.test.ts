// @vitest-environment jsdom

import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, it, vi } from "vitest";
import type { FileDrop } from "../src/app/platform.js";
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
  mockIPC(
    (command, args) => {
      asked.push([command, args]);
      return answers[command];
    },
    { shouldMockEvents: true },
  );
  const platform = tauriPlatform();
  expect(await platform.connectEngine()).toEqual({ port: 1, token: "t" });
  expect(await platform.loadState()).toEqual({ projects: [] });
  await platform.saveState({ projects: [1] });
  expect(await platform.pickFolder("Folder")).toBeUndefined();
  expect(await platform.pickCsvFile("CSV")).toBeUndefined();
  expect(await platform.pickTestFiles("Tests")).toEqual([]);
  const drops: FileDrop[] = [];
  const stop = platform.onFileDrop((drop) => drops.push(drop));
  await vi.waitFor(async () => {
    await emit("tauri://drag-leave", null);
    expect(drops).not.toEqual([]);
  });
  drops.length = 0;
  const position = { x: 1, y: 1 };
  await emit("tauri://drag-enter", { paths: ["/a.zip"], position });
  await emit("tauri://drag-leave", null);
  await emit("tauri://drag-drop", { paths: ["/a.zip"], position });
  expect(drops).toEqual([
    { type: "over" },
    { type: "leave" },
    { type: "drop", files: ["/a.zip"] },
  ]);
  stop();
  await platform.showInFolder("/a");
  await platform.openReport("/a/report.html");
  await platform.readMockviaToken("https://mock.team");
  await platform.saveMockviaToken("https://mock.team", "t");
  await platform.deleteMockviaToken("https://mock.team");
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
  const server = "https://mock.team";
  expect(asked).toContainEqual(["read_mockvia_token", { server }]);
  expect(asked).toContainEqual(["save_mockvia_token", { server, token: "t" }]);
  expect(asked).toContainEqual(["delete_mockvia_token", { server }]);
  expect(asked).toContainEqual(["show_project", { path: "/a" }]);
  expect(asked).toContainEqual(["open_report", { path: "/a/report.html" }]);
});
