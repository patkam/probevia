// @vitest-environment jsdom
import type { EngineEvent } from "@probevia/protocol";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { followRun, stepsOf } from "../src/app/current-run.js";
import { useFormat } from "../src/app/format.js";
import { oneAtATime } from "../src/app/one-at-a-time.js";
import type { Platform } from "../src/app/platform.js";
import {
  baseName,
  parentOf,
  readSavedState,
  withoutProject,
  withProject,
} from "../src/app/saved-state.js";
import { startApp } from "../src/app/start.js";
import { languageOf, startI18n } from "../src/i18n/index.js";

afterEach(cleanup);

it("starts in the language of the computer, or English", () => {
  expect(languageOf(["fr", "th-TH", "en"])).toBe("th");
  expect(languageOf(["en-GB"])).toBe("en");
  expect(languageOf(["fr"])).toBe("en");
  expect(languageOf([])).toBe("en");
});

it("starts even when the saved state cannot be read", async () => {
  const root = document.body.appendChild(document.createElement("div"));
  const platform = {
    loadState: () => Promise.reject(new Error("broken")),
    connectEngine: () => new Promise(() => {}),
    setTitle: async () => {},
    setTheme: async () => {},
    appVersion: async () => ({ version: "0.1.0", canUpdate: false }),
  } as Partial<Platform> as Platform;
  await act(() => startApp(platform, root));
  expect(screen.getByRole("heading").textContent).toBe("Start with a project");
  root.remove();
});

it("remembers projects by their folder", () => {
  expect(readSavedState({ projects: "?" }).projects).toEqual([]);
  const start = readSavedState({
    projects: [{ path: "/a", name: "A" }],
    environments: { "/a": "dev", "/b": "dev" },
    current: "/a",
  });
  const two = withProject(start, { path: "/b", name: "B" });
  expect(withProject(two, { path: "/a", name: "A2" }).projects).toEqual([
    { path: "/a", name: "A2" },
    { path: "/b", name: "B" },
  ]);
  expect(withoutProject(two, "/a")).toEqual({
    projects: [{ path: "/b", name: "B" }],
    environments: { "/b": "dev" },
    current: "/b",
  });
  expect(withoutProject(two, "/b").current).toBe("/a");
  expect(withoutProject(start, "/a").current).toBeUndefined();
});

it("reads Windows and other paths", () => {
  expect(baseName("C:\\QA\\shop\\")).toBe("shop");
  expect(baseName("/qa/shop")).toBe("shop");
  expect(parentOf("C:\\QA\\shop\\")).toBe("C:\\QA\\");
  expect(parentOf("/qa/shop")).toBe("/qa/");
});

function Formatted({ now }: { now: number }) {
  const format = useFormat();
  const before = (ms: number) => format.ago(new Date(now - ms).toISOString());
  return [
    format.duration(12.4),
    format.duration(1540),
    format.duration(125_000),
    before(1000),
    before(3 * 60_000),
    before(5 * 3_600_000),
    before(86_400_000),
    before(30 * 86_400_000),
  ].join(" | ");
}

it("writes times in both languages", async () => {
  const now = Date.parse("2026-12-23T10:00:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  const shown = async (language: "th" | "en") => {
    await startI18n(language);
    const { container, unmount } = render(<Formatted now={now} />);
    const text = container.textContent;
    unmount();
    return text;
  };
  expect(await shown("en")).toBe(
    "12 ms | 1.5 s | 2 min 5 s | this minute | 3 minutes ago | 5 hours ago | yesterday | 23 Nov 2026, 10:00",
  );
  expect(await shown("th")).toBe(
    "12 ms | 1.5 วินาที | 2 นาที 5 วินาที | นาทีนี้ | 3 นาทีที่ผ่านมา | 5 ชั่วโมงที่ผ่านมา | เมื่อวาน | 23 พ.ย. 2026 10:00",
  );
  vi.restoreAllMocks();
});

const step = { goto: "/" };
const started: EngineEvent = {
  type: "runStarted",
  runId: "1",
  path: "/a",
  tests: [
    {
      file: "a",
      name: "a",
      browser: "chromium",
      steps: [
        { phase: "beforeEach", step },
        { phase: "steps", step },
      ],
    },
  ],
};

it("follows a run from its events", () => {
  const result = {
    phase: "steps" as const,
    step,
    status: "passed" as const,
    durationMs: 1,
    reusedSession: false,
  };
  const events: EngineEvent[] = [
    started,
    { type: "testStarted", runId: "1", test: 0 },
    { type: "stepFinished", runId: "1", test: 0, result },
    { type: "testRestarted", runId: "1", test: 0, attempt: 2 },
    { type: "stepFinished", runId: "1", test: 0, result },
    { type: "stepFinished", runId: "1", test: 0, result },
    { type: "stepFinished", runId: "other", test: 0, result },
    { type: "runWarning", runId: "1", message: { text: "careful" } },
    { type: "runBroken", runId: "1", message: { text: "disk full" } },
    { type: "projectChanged", path: "/a" },
  ];
  const run = events.reduce(followRun, undefined);
  expect(run).toMatchObject({
    status: "broken",
    warnings: [{ text: "careful" }],
    broken: { text: "disk full" },
    tests: [{ attempt: 2 }],
  });
  const steps = run?.tests[0] ? stepsOf(run.tests[0]) : [];
  expect(steps.map(({ result: done }) => done?.status)).toEqual([
    undefined,
    "passed",
    "passed",
  ]);
  expect(
    followRun(undefined, { type: "testStarted", runId: "1", test: 0 }),
  ).toBe(undefined);
});

it("finishes a refresh before the next, however often the project changes", async () => {
  const refreshes: PromiseWithResolvers<void>[] = [];
  const started: string[] = [];
  const refresh = oneAtATime((path: string) => {
    started.push(path);
    const next = Promise.withResolvers<void>();
    refreshes.push(next);
    return next.promise;
  });
  const done = refresh("/a");
  await refresh("/a");
  await refresh("/a");
  void refresh("/b");
  expect(started).toEqual(["/a", "/b"]);
  refreshes[0]?.resolve();
  await vi.waitFor(() => expect(started).toEqual(["/a", "/b", "/a"]));
  refreshes[2]?.resolve();
  await done;
  expect(started).toHaveLength(3);
  void refresh("/a");
  expect(started).toHaveLength(4);
});
