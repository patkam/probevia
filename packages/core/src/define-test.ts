import type {
  Browser,
  StepActions,
  StepName,
  StepOf,
  TestFile,
} from "@probevia/schema";
import { callSite } from "./call-site.js";
import type { FilePosition } from "./diagnostics.js";
import type { UniqueValues } from "./unique-values.js";

export type ProbeStepOptions<Name extends StepName> = Omit<StepOf<Name>, Name>;

export type ProbeSteps = {
  [Name in StepName]: (
    action: StepActions[Name],
    options?: ProbeStepOptions<Name>,
  ) => Promise<void>;
};

export interface Probe extends ProbeSteps {
  readonly variables: Readonly<Record<string, string>>;
  readonly pool: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly unique: UniqueValues;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly browser: Browser;
  readonly baseUrl: string | undefined;
}

export type ProbeBody = (p: Probe) => Promise<void> | void;

export type HookName = "beforeEach" | "afterEach";

export type TestOptions = Omit<TestFile, "name" | "steps" | HookName>;

export interface DefinedTest {
  content: unknown;
  body?: ProbeBody;
  position: FilePosition | undefined;
}

export type Hooks = Record<HookName, ProbeBody[]>;

export interface Collection {
  tests: DefinedTest[];
  hooks: Hooks;
}

let collected: Collection | undefined;

function collection(): Collection {
  if (collected) return collected;
  throw new Error("ไฟล์ .probe.ts ต้อง run ด้วยคำสั่ง probevia run");
}

function collect(content: unknown, body?: ProbeBody): void {
  collection().tests.push({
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

function addHook(name: HookName, body: ProbeBody): void {
  if (typeof body !== "function") {
    throw new TypeError(`${name} ต้องมีฟังก์ชัน เช่น ${name}(async (p) => { ... })`);
  }
  collection().hooks[name].push(body);
}

export function beforeEach(body: ProbeBody): void {
  addHook("beforeEach", body);
}

export function afterEach(body: ProbeBody): void {
  addHook("afterEach", body);
}

export async function collectTests(
  load: () => Promise<unknown>,
): Promise<Collection> {
  const result: Collection = {
    tests: [],
    hooks: { beforeEach: [], afterEach: [] },
  };
  collected = result;
  try {
    await load();
  } finally {
    collected = undefined;
  }
  return result;
}
