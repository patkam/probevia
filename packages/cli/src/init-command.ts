import { basename, resolve } from "node:path";
import {
  createProject,
  displayPath,
  ProbeviaError,
  type ProjectTemplate,
} from "@probevia/core";
import type { Browser } from "@probevia/schema";
import { type CliContext, exitCodes, type InitAnswers } from "./io.js";
import { parseEnvironments } from "./parse-environments.js";

export interface InitFlags {
  name?: string;
  url?: string;
  env?: string[];
  browser?: Browser;
  template?: ProjectTemplate;
  yes?: boolean;
  force?: boolean;
}

const defaultUrl = "http://localhost:3000";

export async function initCommand(
  directory: string | undefined,
  flags: InitFlags,
  context: CliContext,
): Promise<number> {
  const dir = resolve(context.cwd, directory ?? ".");
  const name = flags.name ?? (basename(dir) || "my-project");
  const environments = parseEnvironments(flags.env ?? []);
  const firstEnvironmentUrl = Object.values(environments)[0];
  const url = flags.url ?? firstEnvironmentUrl;
  let answers: InitAnswers = {
    name,
    url: url ?? defaultUrl,
    environments,
    ...(flags.browser ? { browser: flags.browser } : {}),
  };
  if (url === undefined && !flags.yes) {
    if (!context.interactive) {
      throw new ProbeviaError({
        message: "ใส่ --url หรือ --yes เมื่อไม่ได้ run ใน terminal",
      });
    }
    const replies = await context.ask({ name });
    if (!replies) return exitCodes.failed;
    answers = replies;
  }
  const result = await createProject({
    dir,
    ...answers,
    template: flags.template,
    force: flags.force,
  });
  for (const file of result.created) context.out(`  สร้าง ${file}`);
  for (const file of result.kept) context.out(`  คงไว้ ${file}`);
  const place =
    dir === context.cwd ? "" : ` ใน ${displayPath(dir, context.cwd)}`;
  context.out(`สร้าง project "${answers.name}"${place} แล้ว ต่อไปใช้ probevia run`);
  return exitCodes.passed;
}
