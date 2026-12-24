import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "dotenv";
import { ProbeviaError } from "./diagnostics.js";
import { safeFileName } from "./file-names.js";
import { ignorePrivateFiles, readIfPresent } from "./private-files.js";
import { replaceFile } from "./replace-file.js";
import type { EnvironmentVariables } from "./variables.js";

const quotes = ["'", "`", '"'];
const quoted = `(?:${quotes.map((quote) => `${quote}[^${quote}]*${quote}`).join("|")})`;

const committedName = "example";

export interface NewSecret {
  name: string;
  value: string;
  environment?: string | undefined;
}

export function secretFileOf(
  root: string,
  environment: string | undefined,
): string {
  if (environment === undefined) return join(root, ".env");
  const isSafe =
    safeFileName(environment) === environment &&
    environment.toLowerCase() !== committedName;
  if (!isSafe) {
    throw new ProbeviaError({
      message: `environment ชื่อ "${environment}" เก็บค่าลับแยกไม่ได้ เพราะใช้เป็นชื่อไฟล์ .env ที่ไม่ขึ้น git ไม่ได้`,
    });
  }
  return join(root, `.env.${environment}`);
}

function withLine(text: string, name: string, line: string): string {
  const earlier = new RegExp(
    `^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=(?:[ \\t]*${quoted})?.*$`,
    "gm",
  );
  const last = [...text.matchAll(earlier)].at(-1);
  if (last) {
    const end = last.index + last[0].length;
    const rest = text.slice(end);
    return `${text.slice(0, last.index)}${line}${rest}`;
  }
  const separator = text === "" || text.endsWith("\n") ? "" : "\n";
  return `${text}${separator}${line}\n`;
}

const sameValues = (
  left: Record<string, string>,
  right: Record<string, string>,
) =>
  Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([name, value]) => right[name] === value);

export async function saveSecret(
  root: string,
  { name, value, environment }: NewSecret,
  processEnv: EnvironmentVariables,
): Promise<void> {
  if (processEnv[name] !== undefined) {
    throw new ProbeviaError({
      message: `เครื่องนี้ตั้ง ${name} ใน environment variable ไว้แล้ว และค่านั้นถูกใช้แทนค่าใน .env`,
    });
  }
  const file = secretFileOf(root, environment);
  const current = await readIfPresent(file);
  const text = current ?? "";
  const wanted = { ...parse(text), [name]: value };
  const written = quotes
    .map((quote) => withLine(text, name, `${name}=${quote}${value}${quote}`))
    .find((candidate) => sameValues(parse(candidate), wanted));
  if (written === undefined) {
    throw new ProbeviaError({
      file,
      message: `เขียนค่าของ ${name} ลงไฟล์นี้ไม่ได้ เปิดไฟล์แล้วแก้เอง`,
    });
  }
  await ignorePrivateFiles(root);
  if (current === undefined) {
    await writeFile(file, written, { flag: "wx", mode: 0o600 });
  } else {
    await replaceFile(file, written);
  }
}
