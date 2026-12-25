import { EventEmitter } from "node:events";
import { join } from "node:path";
import {
  type AttemptResult,
  describeStep,
  displayPath,
  formatPosition,
  type PreparedTest,
  type RunEvents,
  type RunResult,
  rowTitle,
  type StepResult,
  type StepStatus,
  type TestResult,
} from "@probevia/core";
import { percentOf, unusedWires } from "@probevia/reporter";
import type { MockviaReport } from "@probevia/schema";
import { createColors } from "picocolors";
import type { CliContext } from "./io.js";

const marks: Record<StepStatus, string> = {
  passed: "✓",
  failed: "✗",
  skipped: "-",
};

const phaseNames = {
  beforeEach: "ก่อน test",
  test: "test",
  afterEach: "หลัง test",
};

const listedWires = 10;

type StepPhase = keyof typeof phaseNames;

function formatTime(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

type Titled = Pick<PreparedTest, "name" | "browser" | "row">;

export function testTitles(tests: readonly Titled[]) {
  const several = new Set(tests.map(({ browser }) => browser)).size > 1;
  return ({ name, browser, row }: Titled) => {
    const title = row ? `${name} · ${rowTitle(row)}` : name;
    return several ? `${title} (${browser})` : title;
  };
}

export const reporterNames = ["pretty", "dot", "json"] as const;

export type ReporterName = (typeof reporterNames)[number];

export interface ReporterOptions {
  titleOf(test: Titled): string;
  skipped: number;
}

type Colors = ReturnType<typeof createColors>;

const colorOf = (colors: Colors, status: StepStatus) =>
  ({ passed: colors.green, failed: colors.red, skipped: colors.dim })[status];

class Printer {
  readonly #context: CliContext;
  readonly #options: ReporterOptions;
  readonly #colors: Colors;
  #runDir = "";
  #phase: StepPhase = "test";
  #errorShown = false;

  constructor(context: CliContext, options: ReporterOptions) {
    this.#context = context;
    this.#options = options;
    this.#colors = createColors(context.color ?? false);
  }

  startRun(dir: string): void {
    this.#runDir = dir;
  }

  title(test: Titled): void {
    this.#phase = "test";
    this.#errorShown = false;
    this.#context.out(`\n${this.#colors.bold(this.#options.titleOf(test))}`);
  }

  step(result: StepResult): void {
    const { cwd, out } = this.#context;
    const { yellow, red, dim } = this.#colors;
    const { status, step, position, error } = result;
    const phase = result.phase ?? "test";
    if (phase !== this.#phase) out(`  ${phaseNames[phase]}`);
    this.#phase = phase;
    const mark = colorOf(this.#colors, status)(marks[status]);
    const skipped = result.reusedSession ? "ใช้ session เดิม" : "ข้าม";
    const time = status === "skipped" ? skipped : formatTime(result.durationMs);
    const detail = (text: string) => out(`      ${text}`);
    out(`  ${mark} ${describeStep(step)} ${dim(`(${time})`)}`);
    if (result.usedFallback) {
      detail(yellow(`ใช้ locator สำรอง ${result.usedFallback}`));
    }
    if (result.screenshotError) {
      detail(yellow(`ถ่ายภาพไม่ได้: ${result.screenshotError}`));
    }
    if (!error) return;
    this.#errorShown = true;
    detail(red(error.replaceAll("\n", "\n      ")));
    detail(formatPosition(position, cwd));
    for (const call of position.calls.toReversed()) {
      detail(`เรียกจาก ${formatPosition(call, cwd)} (use ${call.flow})`);
    }
  }

  expired(flow: string): void {
    this.#phase = "test";
    const { yellow } = this.#colors;
    this.#context.out(yellow(`  session เดิมของ ${flow} ใช้ไม่ได้แล้ว login ใหม่`));
  }

  retry(
    { error, errorAt }: AttemptResult,
    attempt: number,
    attempts: number,
  ): void {
    const { cwd, out } = this.#context;
    const { red, yellow } = this.#colors;
    if (error && !this.#errorShown) {
      out(`  ${red(error)}`);
      if (errorAt) out(`  ${formatPosition(errorAt, cwd)}`);
    }
    this.#phase = "test";
    this.#errorShown = false;
    out(yellow(`  พัง กำลัง run ซ้ำ รอบที่ ${attempt} จากไม่เกิน ${attempts}`));
  }

  endTest(result: TestResult): void {
    const { cwd, out } = this.#context;
    const { steps, error, errorAt, status, durationMs, row } = result;
    const { red, yellow, dim } = this.#colors;
    const reported = steps.some((step) => step.error !== undefined);
    if (error && !reported) out(`  ${red(error)}`);
    if (errorAt) out(`  ${formatPosition(errorAt, cwd)}`);
    if (row && status === "failed") {
      const { file, line } = row;
      const place = formatPosition({ file, line, column: 1 }, cwd);
      out(yellow(`  ตรวจข้อมูลทดสอบแถวที่ ${row.number} ที่ ${place}`));
    }
    const mark = colorOf(this.#colors, status)(marks[status]);
    const title = this.#options.titleOf(result);
    const pictures = steps
      .filter((step) => step.status === "failed")
      .flatMap((step) => step.screenshots);
    for (const { path } of pictures) {
      out(`  ภาพ: ${displayPath(join(this.#runDir, path), cwd)}`);
    }
    const flaky = result.flaky
      ? yellow(` flaky ผ่านในรอบที่ ${result.attempts?.length}`)
      : "";
    out(`${mark} ${title}${flaky} ${dim(`(${formatTime(durationMs)})`)}`);
  }

  dot({ status }: TestResult): void {
    const color = colorOf(this.#colors, status);
    this.#context.write(color(status === "passed" ? "." : "F"));
  }

  coverage({ coverage }: MockviaReport): void {
    const { out } = this.#context;
    const { yellow, dim } = this.#colors;
    const { used, total, partial } = coverage;
    const only = partial ? " นับเฉพาะ test ที่ run รอบนี้" : "";
    out(
      `mock coverage ${percentOf(used, total)}% (ใช้ ${used} จาก ${total} ทาง)${only}`,
    );
    const unused = unusedWires(coverage);
    for (const wire of unused.slice(0, listedWires)) {
      const { method, url, status, response, matcher } = wire;
      const way = matcher === undefined ? "default" : `matcher ${matcher}`;
      out(
        yellow(
          `  ยังไม่มี test ที่ได้ ${status ?? response} จาก ${method} ${url} (${way})`,
        ),
      );
    }
    if (unused.length > listedWires) {
      out(dim(`  และอีก ${unused.length - listedWires} ทาง ดูใน report`));
    }
  }

  summary({ tests, mockvia }: RunResult): void {
    const { green, red, yellow } = this.#colors;
    const { skipped } = this.#options;
    const passed = tests.filter(({ status }) => status === "passed").length;
    const failed = tests.length - passed;
    const different = new Set(tests.map(({ file, name }) => `${file} ${name}`));
    const unit = tests.length > different.size ? "รอบ" : "test";
    const total = tests.reduce((sum, { durationMs }) => sum + durationMs, 0);
    const flaky = tests.filter((test) => test.flaky).length;
    const counts = [
      green(`ผ่าน ${passed}`),
      ...(flaky > 0 ? [yellow(`(flaky ${flaky})`)] : []),
      failed > 0 ? red(`พัง ${failed}`) : `พัง ${failed}`,
      ...(skipped > 0 ? [`ข้าม ${skipped}`] : []),
    ];
    this.#context.out(
      `\n${counts.join(" ")} จาก ${tests.length} ${unit} ใช้เวลา ${formatTime(total)}`,
    );
    if (mockvia) this.coverage(mockvia);
  }
}

function printPretty(events: RunEvents, printer: Printer): void {
  events.on("testStart", (test) => printer.title(test));
  events.on("stepEnd", (step) => printer.step(step));
  events.on("sessionExpired", (flow) => printer.expired(flow));
  events.on("testRetry", (failed, attempt, attempts) =>
    printer.retry(failed, attempt, attempts),
  );
  events.on("testEnd", (test) => printer.endTest(test));
  events.on("runEnd", (run) => printer.summary(run));
}

function printDots(events: RunEvents, printer: Printer, newLine: () => void) {
  events.on("testEnd", (test) => printer.dot(test));
  events.on("runEnd", (run) => {
    newLine();
    for (const test of run.tests.filter(({ status }) => status === "failed")) {
      printer.title(test);
      for (const step of test.steps) {
        if (step.status === "failed") printer.step(step);
      }
      printer.endTest(test);
    }
    printer.summary(run);
  });
}

export function createTerminalReporter(
  name: ReporterName,
  context: CliContext,
  options: ReporterOptions,
): RunEvents {
  const events: RunEvents = new EventEmitter();
  const printer = new Printer(context, options);
  events.on("runStart", ({ dir }) => printer.startRun(dir));
  events.on("warning", (message) => context.err(`คำเตือน: ${message}`));
  if (name === "pretty") printPretty(events, printer);
  if (name === "dot") printDots(events, printer, () => context.write("\n"));
  return events;
}
