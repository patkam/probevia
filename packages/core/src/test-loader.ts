import {
  type FlowFile,
  flowFileShape,
  type Step,
  type StepName,
  stepActionSchemas,
  stepNames,
  stepOptionSchemas,
  type TestFile,
  testFileShape,
  useWithSchema,
} from "@probevia/schema";
import { z } from "zod";
import { CallSource } from "./call-site.js";
import type { DefinedTest, Hooks, ProbeBody } from "./define-test.js";
import { desktopOnly, isDesktopOnly } from "./desktop-only.js";
import {
  type Diagnostic,
  type FilePosition,
  ProbeviaError,
} from "./diagnostics.js";
import { isTypeScriptTest } from "./discover.js";
import { readText } from "./replace-file.js";
import type { Path, Source } from "./source.js";
import { didYouMean } from "./suggest.js";
import { loadTypeScriptTests } from "./typescript-loader.js";
import { TypeScriptFile } from "./typescript-source.js";
import { toDiagnostics } from "./validate.js";
import { YamlSource } from "./yaml-source.js";

const stepOptionNames = Object.keys(stepOptionSchemas);
const anySteps = z.array(z.unknown()).min(1);
const looseSteps = { steps: anySteps };
const {
  beforeEach: _before,
  afterEach: _after,
  ...optionsShape
} = testFileShape;
const testHeaderSchema = z.strictObject({
  ...testFileShape,
  ...looseSteps,
  beforeEach: anySteps.optional(),
  afterEach: anySteps.optional(),
});
const optionsSchema = z.strictObject(optionsShape);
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
  "frame",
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
  "route",
  "response",
  "preset",
  "matcher",
  "body",
  "query",
  "times",
];

export type StepField = "beforeEach" | "steps" | "afterEach";

export const stepFields: readonly StepField[] = [
  "beforeEach",
  "steps",
  "afterEach",
];

export interface LoadedTest {
  file: string;
  source: Source;
  test: TestFile;
  body?: ProbeBody;
  hooks?: Hooks;
}

export interface LoadedFlow {
  file: string;
  source: Source;
  flow: FlowFile;
}

function isStepName(key: string): key is StepName {
  return Object.hasOwn(stepActionSchemas, key);
}

export function checkStep(
  source: Source,
  step: unknown,
  path: Path,
): Diagnostic[] {
  if (step === null || typeof step !== "object" || Array.isArray(step)) {
    const hint =
      typeof step === "string" && isStepName(step) ? ` เช่น ${step}: ...` : "";
    return [source.at(path, `step ต้องมีชื่อและค่า${hint}`)];
  }
  const keys = Object.keys(step);
  const names = keys.filter(isStepName);
  const allowed =
    names[0] === "use" ? [...stepOptionNames, "with"] : stepOptionNames;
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
  checks.push(...Object.entries(stepOptionSchemas));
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
  source: Source,
  schema: z.ZodType<Header>,
  knownKeys: readonly string[],
) {
  const header = schema.safeParse(source.value);
  const diagnostics = header.success
    ? []
    : toDiagnostics(source, header.error.issues, source.value, [], knownKeys);
  for (const field of stepFields) {
    const steps = (source.value as Record<string, unknown> | null)?.[field];
    if (!knownKeys.includes(field) || !Array.isArray(steps)) continue;
    diagnostics.push(
      ...steps.flatMap((step, index) =>
        checkStep(source, step, [field, index]),
      ),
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
  const parsed = parseStepsFile(
    new YamlSource(file, text),
    testHeaderSchema,
    keys,
  );
  return { file, source: parsed.source, test: parsed.content as TestFile };
}

export function parseFlow(file: string, text: string): LoadedFlow {
  const keys = Object.keys(flowHeaderSchema.shape);
  const parsed = parseStepsFile(
    new YamlSource(file, text),
    flowHeaderSchema,
    keys,
  );
  return { file, source: parsed.source, flow: parsed.content };
}

function parseOrUndefined(
  file: string,
  text: string,
): TypeScriptFile | undefined {
  try {
    return new TypeScriptFile(file, text);
  } catch {
    return undefined;
  }
}

function parseDefinedTest(
  { content, body }: DefinedTest,
  source: Source,
): LoadedTest {
  const { file } = source;
  if (!body) {
    const keys = Object.keys(testHeaderSchema.shape);
    const parsed = parseStepsFile(source, testHeaderSchema, keys);
    return { file, source, test: parsed.content as TestFile };
  }
  const options = optionsSchema.safeParse(content);
  if (!options.success) {
    const keys = Object.keys(optionsSchema.shape);
    throw new ProbeviaError(
      toDiagnostics(source, options.error.issues, content, [], keys),
    );
  }
  return { file, source, test: { ...options.data, steps: [] }, body };
}

function repeatedNames(tests: readonly LoadedTest[]): Diagnostic[] {
  return tests.flatMap(({ source, test }, index) =>
    tests.slice(0, index).some((other) => other.test.name === test.name)
      ? [source.at(["name"], `ชื่อ test "${test.name}" ซ้ำกันในไฟล์นี้`)]
      : [],
  );
}

async function loadTypeScript(file: string): Promise<LoadedTest[]> {
  const { tests: defined, hooks } = await loadTypeScriptTests(file);
  if (defined.length === 0) {
    throw new ProbeviaError({
      file,
      message: "ไม่มี test ในไฟล์ ให้เรียก test หรือ defineTest จาก @probevia/test",
    });
  }
  const parsed = parseOrUndefined(file, await readText(file));
  const tests: LoadedTest[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const item of defined) {
    const call: FilePosition = item.position ?? { file, line: 1, column: 1 };
    const source =
      call.file === file && parsed
        ? parsed.sourceOf(item.content, call)
        : new CallSource(call, item.content);
    try {
      tests.push({ ...parseDefinedTest(item, source), file, hooks });
    } catch (error) {
      if (!(error instanceof ProbeviaError)) throw error;
      diagnostics.push(...error.diagnostics);
    }
  }
  diagnostics.push(...repeatedNames(tests));
  if (diagnostics.length > 0) throw new ProbeviaError(diagnostics);
  return tests;
}

export async function loadTests(file: string): Promise<LoadedTest[]> {
  return isTypeScriptTest(file)
    ? loadTypeScript(file)
    : [parseTest(file, await readText(file))];
}
