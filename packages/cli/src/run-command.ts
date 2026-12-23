import {
  displayPath,
  formatDiagnostic,
  type PreparedRun,
  prepareRun,
  run,
} from "@probevia/core";
import { writeReports } from "@probevia/reporter";
import type { Browser } from "@probevia/schema";
import { type CliContext, exitCodes } from "./io.js";
import { createTerminalReporter } from "./terminal-reporter.js";

export interface RunFlags {
  config?: string;
  env?: string;
  tag?: string[];
  grep?: string;
  browser?: Browser;
  timeout?: string;
  headed?: boolean;
  junit?: string;
}

function describeSelection(prepared: PreparedRun): string {
  const { config } = prepared.project;
  const parts = [
    config.name,
    config.envName && `environment ${config.envName}`,
    config.settings.browser,
  ];
  return `${parts.filter(Boolean).join(" · ")}\nเลือก ${prepared.tests.length} จาก ${prepared.found} test`;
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
    overrides: { browser: flags.browser, timeout: flags.timeout },
  });
  const { secrets, warnings } = prepared.project;
  const masked: CliContext = {
    ...context,
    out: (text) => context.out(secrets.mask(text)),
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
        ? "ไม่พบ test file (*.probe.yaml)"
        : "ไม่มี test ที่ตรงกับเงื่อนไข",
    );
    return exitCodes.invalid;
  }
  if (!driver) {
    for (const test of prepared.tests) {
      const file = displayPath(test.file, cwd);
      masked.out(`  - ${test.name} (${test.steps.length} step) ${file}`);
    }
    masked.err("ไฟล์ถูกต้องทั้งหมด แต่ยังไม่ได้ run เพราะเวอร์ชันนี้ยังเปิด browser ไม่ได้");
    return exitCodes.notRun;
  }
  const events = createTerminalReporter(masked);
  const result = await run(prepared, driver, { events, headed: flags.headed });
  const report = await writeReports(prepared, result, {
    cwd,
    junitPath: flags.junit,
  });
  context.out(`report: ${displayPath(report.html, cwd)}`);
  return exitCodes[result.status];
}
