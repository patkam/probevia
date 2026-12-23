import { variableNameRule } from "@probevia/schema";
import type { z } from "zod";
import { desktopOnly, isDesktopOnly } from "./desktop-only.js";
import type { Diagnostic } from "./diagnostics.js";
import { closest, didYouMean } from "./suggest.js";
import type { Path, YamlSource } from "./yaml-source.js";

type Issue = z.core.$ZodIssue;

const typeNames: Record<string, string> = {
  string: "ข้อความ",
  number: "ตัวเลข",
  int: "จำนวนเต็ม",
  boolean: "true หรือ false",
  array: "รายการ (ขึ้นต้นแต่ละข้อด้วย -)",
  object: "ชุดของ field",
  record: "ชุดของ field",
};

function valueAt(root: unknown, path: Path): unknown {
  return path.reduce<unknown>(
    (value, key) => (value as Record<PropertyKey, unknown> | undefined)?.[key],
    root,
  );
}

function isMissing(issue: Issue, input: unknown): boolean {
  return issue.path.length > 0 && valueAt(input, issue.path) === undefined;
}

function cost(issue: Issue, input: unknown): number {
  if (issue.code === "invalid_union") {
    const inner = valueAt(input, issue.path);
    if (issue.errors.length === 0 || inner === undefined) return 10;
    return Math.min(...issue.errors.map((branch) => totalCost(branch, inner)));
  }
  if (issue.code === "unrecognized_keys") return 10 * issue.keys.length;
  if (issue.path.length === 0) return 100;
  return isMissing(issue, input) ? 10 : 1;
}

function totalCost(issues: readonly Issue[], input: unknown): number {
  return issues.reduce((total, issue) => total + cost(issue, input), 0);
}

function alternatives(branches: Issue[][], input: unknown): string[] {
  const names = branches.flatMap((branch) =>
    branch.length === 1 && isMissing(branch[0] as Issue, input)
      ? [String((branch[0] as Issue).path[0])]
      : [],
  );
  return names.length === branches.length ? [...new Set(names)] : [];
}

function invalidType(issue: Issue & { code: "invalid_type" }, input: unknown) {
  if (!issue.message.startsWith("Invalid input")) return issue.message;
  const expected = typeNames[issue.expected] ?? issue.expected;
  const value = valueAt(input, issue.path);
  const quote =
    issue.expected === "string" &&
    (typeof value === "number" || typeof value === "boolean")
      ? ` ใส่เครื่องหมายคำพูดครอบ เช่น "${value}"`
      : "";
  return `ต้องเป็น${expected}${quote}`;
}

function describe(issue: Issue, input: unknown): string {
  switch (issue.code) {
    case "invalid_type":
      return invalidType(issue, input);
    case "invalid_value":
      return `ต้องเป็น ${issue.values.map(String).join(", ")}`;
    case "too_small":
      return issue.origin === "string" || issue.origin === "array"
        ? "ต้องไม่ว่าง"
        : `ต้องไม่น้อยกว่า ${issue.minimum}`;
    case "too_big":
      return `ต้องไม่เกิน ${issue.maximum}`;
    case "invalid_key":
      return `ชื่อ${variableNameRule}`;
    case "invalid_format":
    case "custom":
      return issue.message;
    default:
      return "ค่านี้ใช้ไม่ได้";
  }
}

function samePath(left: Path, right: Path): boolean {
  return (
    left.length === right.length &&
    left.every((segment, index) => segment === right[index])
  );
}

function causedByTypo(
  issue: Issue,
  issues: readonly Issue[],
  input: unknown,
  knownKeys: readonly string[],
): boolean {
  const owner = isMissing(issue, input) ? issue.path.slice(0, -1) : issue.path;
  if (issue.code !== "custom" && owner === issue.path) return false;
  return issues.some(
    (other) =>
      other.code === "unrecognized_keys" &&
      samePath(other.path, owner) &&
      other.keys.some(
        (key) => isDesktopOnly(key) || closest(key, knownKeys) !== undefined,
      ),
  );
}

function unknownKey(key: string, knownKeys: readonly string[]): string {
  if (isDesktopOnly(key)) return desktopOnly(key);
  return knownKeys.includes(key)
    ? `field "${key}" ใช้ตรงนี้ไม่ได้`
    : `field "${key}" ไม่รู้จัก${didYouMean(key, knownKeys)}`;
}

function quotedTextExpected(branches: Issue[][], input: unknown) {
  return ["number", "boolean"].includes(typeof input)
    ? branches
        .flat()
        .find(
          (issue) =>
            issue.code === "invalid_type" &&
            issue.expected === "string" &&
            issue.path.length === 0,
        )
    : undefined;
}

export function toDiagnostics(
  source: YamlSource,
  issues: readonly Issue[],
  input: unknown,
  base: Path,
  knownKeys: readonly string[] = [],
): Diagnostic[] {
  return issues.flatMap((issue) => {
    if (causedByTypo(issue, issues, input, knownKeys)) return [];
    const path = [...base, ...issue.path];
    if (issue.code === "unrecognized_keys") {
      return issue.keys.map((key) =>
        source.atKey([...path, key], unknownKey(key, knownKeys)),
      );
    }
    if (isMissing(issue, input)) {
      return [source.at(path, `ต้องมี field "${String(issue.path.at(-1))}"`)];
    }
    if (issue.code === "invalid_union" && issue.errors.length > 0) {
      const inner = valueAt(input, issue.path);
      const choices = alternatives(issue.errors, inner);
      if (choices.length > 1) {
        return [source.at(path, `ต้องมี field ใดหนึ่งใน ${choices.join(", ")}`)];
      }
      const [best] = [...issue.errors].sort(
        (left, right) => totalCost(left, inner) - totalCost(right, inner),
      );
      if (best && totalCost(best, inner) < 100) {
        return toDiagnostics(source, best, inner, path, knownKeys);
      }
      const quoted = quotedTextExpected(issue.errors, inner);
      return [source.at(path, quoted ? describe(quoted, inner) : "ค่านี้ใช้ไม่ได้")];
    }
    const label =
      issue.path.length > 0 ? `"${String(issue.path.at(-1))}" ` : "";
    return [source.at(path, `${label}${describe(issue, input)}`)];
  });
}
