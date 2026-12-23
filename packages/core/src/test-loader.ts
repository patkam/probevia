import { readFile } from "node:fs/promises";
import {
  type FlowFile,
  flowFileShape,
  type Step,
  type StepName,
  stepActionSchemas,
  stepNames,
  stepTimeoutSchema,
  type TestFile,
  testFileShape,
  useWithSchema,
} from "@probevia/schema";
import { z } from "zod";
import { desktopOnly, isDesktopOnly } from "./desktop-only.js";
import { type Diagnostic, ProbeviaError } from "./diagnostics.js";
import { didYouMean } from "./suggest.js";
import { toDiagnostics } from "./validate.js";
import { YamlSource } from "./yaml-source.js";

const looseSteps = { steps: z.array(z.unknown()).min(1) };
const testHeaderSchema = z.strictObject({ ...testFileShape, ...looseSteps });
const flowHeaderSchema = z.strictObject({ ...flowFileShape, ...looseSteps });

const actionKeys = [
  "text",
  "label",
  "placeholder",
  "testId",
  "css",
  "role",
  "name",
  "fallback",
  "into",
  "from",
  "option",
  "files",
  "visible",
  "hidden",
  "count",
  "value",
  "url",
  "contains",
  "equals",
  "matches",
  "expect",
];

export interface LoadedTest {
  file: string;
  source: YamlSource;
  test: TestFile;
}

export interface LoadedFlow {
  file: string;
  source: YamlSource;
  flow: FlowFile;
}

function isStepName(key: string): key is StepName {
  return Object.hasOwn(stepActionSchemas, key);
}

function checkStep(
  source: YamlSource,
  step: unknown,
  index: number,
): Diagnostic[] {
  const path = ["steps", index];
  if (step === null || typeof step !== "object" || Array.isArray(step)) {
    const hint =
      typeof step === "string" && isStepName(step) ? ` เช่น ${step}: ...` : "";
    return [source.at(path, `step ต้องมีชื่อและค่า${hint}`)];
  }
  const keys = Object.keys(step);
  const names = keys.filter(isStepName);
  const allowed = names[0] === "use" ? ["timeout", "with"] : ["timeout"];
  const unknown = keys.filter(
    (key) => !isStepName(key) && !allowed.includes(key),
  );
  const diagnostics = unknown.map((key) =>
    source.atKey(
      [...path, key],
      names.length > 0
        ? `field "${key}" ใช้ใน step "${names[0]}" ไม่ได้${didYouMean(key, allowed)}`
        : isDesktopOnly(key)
          ? desktopOnly(key)
          : `step "${key}" ไม่รู้จัก${didYouMean(key, stepNames)}`,
    ),
  );
  if (names.length === 0 && unknown.length === 0) {
    diagnostics.push(source.at(path, "step ต้องมีคำสั่งหนึ่งอย่าง เช่น click"));
  }
  if (names.length > 1) {
    diagnostics.push(
      source.atKey(
        [...path, names[1] as string],
        `หนึ่ง step มีได้คำสั่งเดียว แต่เจอ ${names.join(", ")} ให้แยกเป็นคนละ step`,
      ),
    );
  }
  const values = step as Record<string, unknown>;
  const checks: [string, z.ZodType][] = names.map((name) => [
    name,
    stepActionSchemas[name],
  ]);
  checks.push(["timeout", stepTimeoutSchema]);
  if (allowed.includes("with")) checks.push(["with", useWithSchema]);
  for (const [key, schema] of checks) {
    const wrapped = { [key]: values[key] };
    const result = z.object({ [key]: schema }).safeParse(wrapped);
    if (!result.success) {
      diagnostics.push(
        ...toDiagnostics(
          source,
          result.error.issues,
          wrapped,
          path,
          actionKeys,
        ),
      );
    }
  }
  return diagnostics;
}

function parseStepsFile<Header extends { steps: unknown[] }>(
  file: string,
  text: string,
  schema: z.ZodType<Header>,
  knownKeys: readonly string[],
) {
  const source = new YamlSource(file, text);
  const header = schema.safeParse(source.value);
  const diagnostics = header.success
    ? []
    : toDiagnostics(source, header.error.issues, source.value, [], knownKeys);
  const steps = (source.value as { steps?: unknown } | null)?.steps;
  if (Array.isArray(steps)) {
    diagnostics.push(
      ...steps.flatMap((step, index) => checkStep(source, step, index)),
    );
  }
  if (!header.success || diagnostics.length > 0) {
    throw new ProbeviaError(diagnostics);
  }
  return {
    source,
    content: { ...header.data, steps: header.data.steps as Step[] },
  };
}

export function parseTest(file: string, text: string): LoadedTest {
  const keys = Object.keys(testHeaderSchema.shape);
  const parsed = parseStepsFile(file, text, testHeaderSchema, keys);
  return { file, source: parsed.source, test: parsed.content };
}

export function parseFlow(file: string, text: string): LoadedFlow {
  const keys = Object.keys(flowHeaderSchema.shape);
  const parsed = parseStepsFile(file, text, flowHeaderSchema, keys);
  return { file, source: parsed.source, flow: parsed.content };
}

export async function loadTest(file: string): Promise<LoadedTest> {
  return parseTest(file, await readFile(file, "utf8"));
}
