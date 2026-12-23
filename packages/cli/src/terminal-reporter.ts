import { EventEmitter } from "node:events";
import {
  describeStep,
  formatPosition,
  type PreparedTest,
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

type Titled = Pick<PreparedTest, "name" | "browser">;

export function testTitles(tests: readonly Titled[]) {
  const several = new Set(tests.map(({ browser }) => browser)).size > 1;
  return ({ name, browser }: Titled) =>
    several ? `${name} (${browser})` : name;
}

export function createTerminalReporter(
  { cwd, out }: CliContext,
  titleOf: (test: Titled) => string,
): RunEvents {
  const events: RunEvents = new EventEmitter();
  events.on("testStart", (test) => out(`\n${titleOf(test)}`));
  events.on("stepEnd", (result) => {
    const { status, step, position, error, usedFallback, screenshotError } =
      result;
    const skipped = result.reusedSession ? "ใช้ session เดิม" : "ข้าม";
    const time = status === "skipped" ? skipped : formatTime(result.durationMs);
    out(`  ${marks[status]} ${describeStep(step)} (${time})`);
    if (usedFallback) out(`      ใช้ locator สำรอง ${usedFallback}`);
    if (screenshotError) out(`      ถ่ายภาพไม่ได้: ${screenshotError}`);
    if (error) {
      out(`      ${error}`);
      out(`      ${formatPosition(position, cwd)}`);
      for (const call of position.calls.toReversed()) {
        out(`      เรียกจาก ${formatPosition(call, cwd)} (use ${call.flow})`);
      }
    }
  });
  events.on("sessionExpired", (flow) =>
    out(`  session เดิมของ ${flow} ใช้ไม่ได้แล้ว login ใหม่`),
  );
  events.on("testEnd", (result) => {
    const { steps, error, errorAt, status, durationMs } = result;
    const reported = steps.some((step) => step.error !== undefined);
    if (error && !reported) out(`  ${error}`);
    if (errorAt) out(`  ${formatPosition(errorAt, cwd)}`);
    out(`${marks[status]} ${titleOf(result)} (${formatTime(durationMs)})`);
  });
  events.on("runEnd", ({ tests }) => {
    const passed = tests.filter(({ status }) => status === "passed").length;
    const different = new Set(tests.map(({ file, name }) => `${file} ${name}`));
    const unit = tests.length > different.size ? "รอบ" : "test";
    const total = tests.reduce((sum, { durationMs }) => sum + durationMs, 0);
    out(
      `\nผ่าน ${passed} พัง ${tests.length - passed} จาก ${tests.length} ${unit} ใช้เวลา ${formatTime(total)}`,
    );
  });
  return events;
}
