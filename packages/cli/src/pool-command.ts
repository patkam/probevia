import { dirname, resolve } from "node:path";
import {
  displayPath,
  findConfig,
  formatDiagnostic,
  importPool,
  listPools,
  type PoolProject,
  ProbeviaError,
  poolEnvironments,
  readConfig,
  releasePoolRun,
} from "@probevia/core";
import type { Command } from "commander";
import { type CliContext, exitCodes } from "./io.js";

interface PoolFlags {
  env?: string;
  config?: string;
}

async function openProject(
  { env, config }: PoolFlags,
  { cwd }: CliContext,
): Promise<PoolProject> {
  const file = config ? resolve(cwd, config) : await findConfig(cwd);
  if (!file) {
    throw new ProbeviaError({ message: "ไม่พบ probevia.config.yaml" });
  }
  return {
    root: dirname(file),
    config: await readConfig(file),
    environment: env,
  };
}

async function printPools(flags: PoolFlags, context: CliContext) {
  const project = await openProject(flags, context);
  const environments =
    flags.env === undefined ? poolEnvironments(project.config) : [flags.env];
  let count = 0;
  for (const environment of environments) {
    const pools = await listPools({ ...project, environment });
    count += pools.length;
    for (const pool of pools) {
      const { name, available, reserved, used, problems } = pool;
      context.out(
        `${environment}/${name}  ว่าง ${available}  จอง ${reserved}  ใช้แล้ว ${used}`,
      );
      for (const problem of problems) {
        context.err(formatDiagnostic(problem, context.cwd));
      }
    }
  }
  if (count === 0) {
    context.out("ยังไม่มี pool เพิ่มได้ด้วย probevia pool import <name> <file.csv>");
  }
}

export function addPoolCommands(
  program: Command,
  context: CliContext,
  finish: (code: number) => void,
): void {
  const pool = program
    .command("pool")
    .description("ข้อมูลใช้ครั้งเดียวใน pools/ ของ project");
  const add = (name: string, description: string) =>
    pool
      .command(name)
      .description(description)
      .option("--env <name>", "environment ใน probevia.config.yaml")
      .option("--config <file>", "ที่อยู่ของ probevia.config.yaml");
  add(
    "list",
    "แสดงจำนวนแถวที่ว่าง จองอยู่ และใช้แล้ว ถ้าไม่ใส่ --env จะแสดงทุก environment",
  ).action(async (flags: PoolFlags) => {
    await printPools(flags, context);
    finish(exitCodes.passed);
  });
  add("import", "เพิ่มแถวจากไฟล์ CSV โดยข้ามแถวที่ซ้ำกับของเดิม")
    .argument("<name>", "ชื่อ pool")
    .argument("<file>", "ไฟล์ CSV ที่บรรทัดแรกเป็นชื่อคอลัมน์")
    .action(async (name: string, file: string, flags: PoolFlags) => {
      const result = await importPool(await openProject(flags, context), name, {
        file: resolve(context.cwd, file),
      });
      const repeated =
        result.repeated > 0 ? ` ข้ามแถวที่ซ้ำ ${result.repeated} แถว` : "";
      context.out(
        `เพิ่ม ${result.added} แถวใน ${displayPath(result.file, context.cwd)}${repeated}`,
      );
      finish(exitCodes.passed);
    });
  add("release", "คืนแถวที่การรันหนึ่งใช้หรือจองไว้ ให้กลับเป็นว่าง")
    .argument("<name>", "ชื่อ pool")
    .requiredOption("--run <id>", "id หรือชื่อโฟลเดอร์ของการรัน")
    .action(async (name: string, flags: PoolFlags & { run: string }) => {
      const project = await openProject(flags, context);
      const released = await releasePoolRun(project, name, flags.run);
      context.out(`คืน ${released} แถวใน pool "${name}"`);
      finish(exitCodes.passed);
    });
}
