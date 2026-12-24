import { resolve } from "node:path";
import {
  displayPath,
  formatDiagnostic,
  loadProject,
  PoolShortageError,
  ProbeviaError,
  parseDuration,
  projectTemplates,
  rebuildHistory,
} from "@probevia/core";
import {
  browserSchema,
  captureModeSchema,
  type DownloadableBrowser,
  downloadableBrowserSchema,
} from "@probevia/schema";
import {
  Argument,
  Command,
  CommanderError,
  InvalidArgumentError,
  Option,
} from "commander";
import { type InitFlags, initCommand } from "./init-command.js";
import { type CliContext, exitCodes } from "./io.js";
import { addPoolCommands } from "./pool-command.js";
import { type RunFlags, runCommand } from "./run-command.js";
import { reporterNames } from "./terminal-reporter.js";
import { version } from "./version.js";

const collect = (value: string, previous: string[] = []) => [
  ...previous,
  value,
];

function duration(value: string): string {
  try {
    parseDuration(value);
    return value;
  } catch {
    throw new InvalidArgumentError("ต้องเป็นแบบ 500ms, 5s หรือ 1m");
  }
}

function wholeNumber(value: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  throw new InvalidArgumentError("ต้องเป็นจำนวนเต็มตั้งแต่ 0");
}

const allBrowsers = "all";
const whenNeeded = "auto";

function browserOption(): Option {
  return new Option("--browser <name>", "browser ที่ใช้").choices(
    browserSchema.options,
  );
}

export function buildProgram(
  context: CliContext,
  finish: (code: number) => void,
) {
  const program = new Command("probevia")
    .description("ทดสอบเว็บแบบอัตโนมัติ")
    .version(version)
    .exitOverride()
    .configureOutput({
      writeOut: (text) => context.out(text.trimEnd()),
      writeErr: (text) => context.err(text.trimEnd()),
    });
  program
    .command("run")
    .description("รันเทสต์ทั้งโฟลเดอร์ ไฟล์เดียว หรือตาม glob")
    .argument("[path]", "ถ้าไม่ใส่จะใช้โฟลเดอร์ tests/ ของโปรเจกต์")
    .option("--env <name>", "environment ใน probevia.config.yaml")
    .option("--tag <tag>", "เลือกตาม tag ใส่ได้หลายครั้ง", collect)
    .option("--grep <text>", "เลือกเทสต์ที่ชื่อมีคำนี้")
    .option("--config <file>", "ที่อยู่ของ probevia.config.yaml")
    .option("--timeout <duration>", "เวลารอสูงสุดต่อ step", duration)
    .option("--retries <count>", "จำนวนครั้งที่รันซ้ำเมื่อเทสต์พัง", wholeNumber)
    .addOption(
      new Option("--video <mode>", "กำหนดว่าจะเก็บวิดีโอของเทสต์เมื่อไร").choices(
        captureModeSchema.options,
      ),
    )
    .option("--headed", "เปิดหน้าต่าง browser ให้ดูระหว่างรัน")
    .option("--fresh-session", "เข้าสู่ระบบใหม่ทุกเทสต์ ไม่ใช้ session เดิม")
    .option("--junit <file>", "เขียน JUnit XML ไว้ที่นี่ด้วย")
    .addOption(
      new Option("--reporter <name>", "รูปแบบผลใน terminal")
        .choices(reporterNames)
        .default("pretty"),
    )
    .addOption(
      new Option(
        "--browser <name>",
        "browser ที่ใช้ all คือ chromium, firefox และ webkit",
      ).choices([...browserSchema.options, allBrowsers]),
    )
    .action(async (path: string | undefined, flags: RunFlags) => {
      finish(await runCommand(path, flags, context));
    });
  program
    .command("install-browsers")
    .description("ติดตั้ง browser ที่ใช้รันเทสต์")
    .addArgument(
      new Argument(
        "[browsers...]",
        "ถ้าไม่ใส่จะติดตั้ง chromium ส่วน auto จะติดตั้ง chromium เมื่อไม่มี Chrome หรือ Edge",
      )
        .choices([
          ...downloadableBrowserSchema.options,
          allBrowsers,
          whenNeeded,
        ])
        .default(["chromium"]),
    )
    .option("--with-deps", "ติดตั้ง library ของระบบที่ browser ต้องใช้ (Linux)")
    .action(async (names: string[], flags: { withDeps?: boolean }) => {
      const found = context.driver?.defaultBrowser?.() ?? "chromium";
      if (names.includes(whenNeeded) && context.isBrowserInstalled?.(found)) {
        context.out(`ใช้ ${found} ที่มีในเครื่อง ไม่ต้องลง browser เพิ่ม`);
        return;
      }
      const wanted = names.map((name) =>
        name === whenNeeded ? "chromium" : name,
      );
      const browsers = names.includes(allBrowsers)
        ? downloadableBrowserSchema.options
        : ([...new Set(wanted)] as DownloadableBrowser[]);
      finish(
        (await context.installBrowsers?.(
          browsers,
          flags.withDeps ? ["--with-deps"] : [],
        )) ?? exitCodes.notRun,
      );
    });
  program
    .command("history")
    .description("ประวัติการ run ของ project")
    .command("rebuild")
    .description("สร้าง history.db ใหม่จาก results.json ของทุกการรัน")
    .option("--config <file>", "ที่อยู่ของ probevia.config.yaml")
    .action(async ({ config }: { config?: string }) => {
      const project = await loadProject({
        cwd: context.cwd,
        processEnv: context.processEnv,
        configPath: config,
      });
      const { resultsDir } = project.config.settings;
      const count = await rebuildHistory(resultsDir);
      context.out(
        `สร้างประวัติใหม่จาก ${count} run ใน ${displayPath(resultsDir, context.cwd)}`,
      );
      finish(exitCodes.passed);
    });
  addPoolCommands(program, context, finish);
  program
    .command("mcp")
    .description("เปิด MCP server ผ่าน stdio ให้ AI เช่น Claude ใช้ Probevia")
    .option("--project <path>", "โฟลเดอร์ของโปรเจกต์", ".")
    .option("--projects-dir <path>", "โฟลเดอร์ที่ AI สร้างโปรเจกต์ใหม่ได้")
    .option("--env <name>", "environment ใน probevia.config.yaml")
    .action(
      async (flags: {
        project: string;
        projectsDir?: string;
        env?: string;
      }) => {
        const { project, projectsDir, env } = flags;
        await context.serveMcp?.({
          project: resolve(context.cwd, project),
          ...(projectsDir === undefined
            ? {}
            : { projectsDir: resolve(context.cwd, projectsDir) }),
          ...(env === undefined ? {} : { envName: env }),
        });
        finish(context.serveMcp ? exitCodes.passed : exitCodes.notRun);
      },
    );
  program
    .command("init")
    .description("สร้างโปรเจกต์ใหม่พร้อมเทสต์ตัวอย่าง")
    .argument("[directory]", "โฟลเดอร์ของโปรเจกต์", ".")
    .option("--name <name>", "ชื่อโปรเจกต์")
    .option("--url <url>", "URL ของเว็บเป้าหมาย")
    .option("--env <name=url>", "environment ใส่ได้หลายครั้ง", collect)
    .addOption(browserOption())
    .addOption(
      new Option("--template <name>", "แม่แบบของโปรเจกต์").choices(
        projectTemplates,
      ),
    )
    .option("--yes", "ใช้ค่าเริ่มต้นโดยไม่ถาม")
    .option("--force", "เขียนทับไฟล์ที่มีอยู่")
    .action(async (directory: string, flags: InitFlags) => {
      finish(await initCommand(directory, flags, context));
    });
  return program;
}

export async function execute(
  args: readonly string[],
  context: CliContext,
): Promise<number> {
  let exitCode: number = exitCodes.passed;
  const program = buildProgram(context, (code) => {
    exitCode = code;
  });
  try {
    await program.parseAsync([...args], { from: "user" });
    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? exitCodes.passed : exitCodes.invalid;
    }
    if (error instanceof ProbeviaError) {
      for (const diagnostic of error.diagnostics) {
        context.err(formatDiagnostic(diagnostic, context.cwd));
      }
      return error instanceof PoolShortageError
        ? exitCodes.poolShortage
        : exitCodes.invalid;
    }
    throw error;
  }
}
