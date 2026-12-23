import { EventEmitter } from "node:events";
import {
  describeStep,
  displayPath,
  type RunEvents,
  type StepStatus,
} from "@probevia/core";
import type { CliContext } from "./io.js";

const marks: Record<StepStatus, string> = {
  passed: "✓",
  failed: "✗",
  skipped: "-",
};

function formatTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function createTerminalReporter({ cwd, out }: CliContext): RunEvents {
  const events: RunEvents = new EventEmitter();
  events.on("testStart", (test) => out(`\n${test.name}`));
  events.on("stepEnd", (result, test) => {
    const { status, step, position, error, usedFallback, screenshotError } =
      result;
    const time = status === "skipped" ? "ข้าม" : formatTime(result.durationMs);
    out(`  ${marks[status]} ${describeStep(step)} (${time})`);
    if (usedFallback) out(`      ใช้ locator สำรอง ${usedFallback}`);
    if (screenshotError) out(`      ถ่ายภาพไม่ได้: ${screenshotError}`);
    if (error) {
      out(`      ${error}`);
      out(
        `      ${displayPath(test.file, cwd)}:${position.line}:${position.column}`,
      );
    }
  });
  events.on("testEnd", ({ steps, error, status, name, durationMs }) => {
    const reported = steps.some((step) => step.error !== undefined);
    if (error && !reported) out(`  ${error}`);
    out(`${marks[status]} ${name} (${formatTime(durationMs)})`);
  });
  events.on("runEnd", ({ tests }) => {
    const passed = tests.filter(({ status }) => status === "passed").length;
    const total = tests.reduce((sum, { durationMs }) => sum + durationMs, 0);
    out(
      `\nผ่าน ${passed} พัง ${tests.length - passed} จาก ${tests.length} test ใช้เวลา ${formatTime(total)}`,
    );
  });
  return events;
}
