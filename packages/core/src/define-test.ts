import type {
  Browser,
  StepActions,
  StepName,
  StepOf,
  TestFile,
} from "@probevia/schema";
import { callSite } from "./call-site.js";
import type { FilePosition } from "./diagnostics.js";

export type ProbeStepOptions<Name extends StepName> = Omit<StepOf<Name>, Name>;

export type ProbeSteps = {
  [Name in StepName]: (
    action: StepActions[Name],
    options?: ProbeStepOptions<Name>,
  ) => Promise<void>;
};

export interface Probe extends ProbeSteps {
  readonly variables: Readonly<Record<string, string>>;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly browser: Browser;
  readonly baseUrl: string | undefined;
}

export type ProbeBody = (p: Probe) => Promise<void> | void;

export type TestOptions = Omit<TestFile, "name" | "steps">;

export interface DefinedTest {
  content: unknown;
  body?: ProbeBody;
  position: FilePosition | undefined;
}

let collected: DefinedTest[] | undefined;

function collect(content: unknown, body?: ProbeBody): void {
  if (!collected) {
    throw new Error("ไฟล์ .probe.ts ต้อง run ด้วยคำสั่ง probevia run");
  }
  collected.push({
    content,
    position: callSite(),
    ...(body ? { body } : {}),
  });
}

export function defineTest(test: TestFile): TestFile {
  collect(test);
  return test;
}

export function test(name: string, body: ProbeBody): void;
export function test(name: string, options: TestOptions, body: ProbeBody): void;
export function test(
  name: string,
  optionsOrBody: TestOptions | ProbeBody,
  body?: ProbeBody,
): void {
  if (typeof optionsOrBody === "function") {
    collect({ name }, optionsOrBody);
    return;
  }
  if (typeof body !== "function") {
    throw new TypeError('test ต้องมีฟังก์ชัน เช่น test("ชื่อ", async (p) => { ... })');
  }
  collect({ ...optionsOrBody, name }, body);
}

export async function collectTests(
  load: () => Promise<unknown>,
): Promise<DefinedTest[]> {
  const tests: DefinedTest[] = [];
  collected = tests;
  try {
    await load();
  } finally {
    collected = undefined;
  }
  return tests;
}
