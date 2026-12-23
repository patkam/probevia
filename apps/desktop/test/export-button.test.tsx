// @vitest-environment jsdom
import type { EngineEvent } from "@probevia/protocol";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ExportButton } from "../src/features/results/export-button.js";
import { startI18n } from "../src/i18n/index.js";

const listeners = vi.hoisted(() => new Set<(event: EngineEvent) => void>());

vi.mock("../src/app/engine.js", () => ({
  useEngine: () => ({
    onEvent: (listener: (event: EngineEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  }),
}));
vi.mock("../src/app/failures.js", () => ({
  useAttempt: () => (action: () => Promise<unknown>) => action(),
}));
vi.mock("../src/app/platform.js", () => ({
  usePlatform: () => ({ pickSaveFile: async () => "C:\\Users\\a\\all.zip" }),
}));

const tell = (to: string, done: number, total: number) =>
  act(() => {
    for (const listener of listeners) {
      listener({ type: "exportProgress", to, done, total });
      listener({ type: "projectChanged", path: to });
    }
  });

it("counts the files while it saves, then names the saved file", async () => {
  await startI18n("th");
  const saving = Promise.withResolvers<void>();
  render(
    <ExportButton
      name="all.zip"
      label="ดาวน์โหลด"
      onSave={() => saving.promise}
    />,
  );
  await tell("C:\\Users\\a\\all.zip", 1, 100);
  await userEvent.click(screen.getByRole("button", { name: "ดาวน์โหลด" }));
  expect(screen.getByRole("button", { name: "กำลังบันทึก" })).toBeTruthy();
  await tell("other.zip", 4, 100);
  expect(screen.getByRole("button", { name: "กำลังบันทึก" })).toBeTruthy();
  await tell("C:\\Users\\a\\all.zip", 7, 100);
  expect(
    screen.getByRole<HTMLButtonElement>("button", {
      name: "กำลังบันทึก 7 / 100",
    }).disabled,
  ).toBe(true);
  await act(async () => saving.resolve());
  await screen.findByRole("button", { name: "บันทึกแล้ว: all.zip" });
});
