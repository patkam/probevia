import { readFile } from "node:fs/promises";
import {
  displayPath,
  formatDiagnostic,
  type PreparedRun,
  prepareRun,
  run,
} from "@probevia/core";
import { writeReports } from "@probevia/reporter";
import {
  type Browser,
  type CaptureMode,
  downloadableBrowserSchema,
} from "@probevia/schema";
import { type CliContext, exitCodes } from "./io.js";
import {
  createTerminalReporter,
  type ReporterName,
  testTitles,
} from "./terminal-reporter.js";

export interface RunFlags {
  config?: string;
  env?: string;
  tag?: string[];
  grep?: string;
  browser?: Browser | "all";
  timeout?: string;
  headed?: boolean;
  junit?: string;
  reporter: ReporterName;
  freshSession?: boolean;
  retries?: number;
  video?: CaptureMode;
}

function describeSelection(prepared: PreparedRun): string {
  const { config } = prepared.project;
  const { found, selected, tests } = prepared;
  const browsers = [...new Set(tests.map(({ browser }) => browser))];
  const runs =
    tests.length > selected ? ` รวม ${tests.length} รอบตาม browser` : "";
  const parts = [
    config.name,
    config.envName && `environment ${config.envName}`,
    browsers.join(", ") || config.settings.browser,
  ];
  return `${parts.filter(Boolean).join(" · ")}\nเลือก ${selected} จาก ${found} test${runs}`;
}

function chosenBrowsers(
  browser: RunFlags["browser"],
): readonly Browser[] | undefined {
  if (browser === undefined) return undefined;
  return browser === "all" ? downloadableBrowserSchema.options : [browser];
}

export async function runCommand(
  path: string | undefined,
  flags: RunFlags,
  context: CliContext,
): Promise<number> {
  const { cwd, processEnv, driver } = context;
  const prepared = await prepareRun({
    cwd,
    processEnv,
    path,
    configPath: flags.config,
    envName: flags.env,
    tags: flags.tag,
    grep: flags.grep,
    browsers: chosenBrowsers(flags.browser),
    defaultBrowser: driver?.defaultBrowser?.(),
    overrides: {
      timeout: flags.timeout,
      retries: flags.retries,
      capture: { video: flags.video },
      ...(flags.freshSession ? { keepSession: false } : {}),
    },
  });
  const { secrets, warnings } = prepared.project;
  const onlyJson = flags.reporter === "json";
  const print = onlyJson ? context.err : context.out;
  const masked: CliContext = {
    ...context,
    out: (text) => print(secrets.mask(text)),
    err: (text) => context.err(secrets.mask(text)),
  };
  for (const warning of warnings) {
    masked.err(`คำเตือน: ${formatDiagnostic(warning, cwd)}`);
  }
  masked.out(describeSelection(prepared));
  if (prepared.excludedByEnvironment > 0) {
    masked.out(
      `ข้าม ${prepared.excludedByEnvironment} test ที่ไม่ได้ตั้งให้ run ใน environment นี้`,
    );
  }
  if (prepared.tests.length === 0) {
    masked.err(
      prepared.found === 0
        ? "ไม่พบ test file (*.probe.yaml หรือ *.probe.ts)"
        : "ไม่มี test ที่ตรงกับเงื่อนไข",
    );
    return exitCodes.invalid;
  }
  const titleOf = testTitles(prepared.tests);
  if (!driver) {
    for (const test of prepared.tests) {
      const file = displayPath(test.file, cwd);
      const steps = test.script ? "" : ` (${test.steps.length} step)`;
      masked.out(`  - ${titleOf(test)}${steps} ${file}`);
    }
    masked.err("ไฟล์ถูกต้องทั้งหมด แต่ยังไม่ได้ run เพราะเวอร์ชันนี้ยังเปิด browser ไม่ได้");
    return exitCodes.notRun;
  }
  const events = createTerminalReporter(flags.reporter, masked, {
    titleOf,
    skipped: prepared.excludedByEnvironment,
  });
  const result = await run(prepared, driver, {
    events,
    headed: flags.headed,
    source: "cli",
  });
  const report = await writeReports(prepared, result, {
    cwd,
    junitPath: flags.junit,
    warn: (message) => masked.err(`คำเตือน: ${message}`),
  });
  print(`report: ${displayPath(report.html, cwd)}`);
  if (onlyJson) context.out((await readFile(report.json, "utf8")).trimEnd());
  return exitCodes[result.status];
}
