import { type Step, type StepName, stepNames } from "@probevia/schema";
import { callSite } from "./call-site.js";
import type { Probe, ProbeSteps } from "./define-test.js";
import type { FilePosition } from "./diagnostics.js";
import type { PreparedTest } from "./prepare.js";
import { looksSecret, type SecretRegistry } from "./secrets.js";
import type { EnvironmentVariables } from "./variables.js";

export interface ProbeContext {
  test: PreparedTest;
  variables(): Readonly<Record<string, string>>;
  env: EnvironmentVariables;
  secrets: SecretRegistry;
  runStep(step: Step, position: FilePosition): Promise<void>;
}

function watchSecrets(
  env: EnvironmentVariables,
  secrets: SecretRegistry,
): EnvironmentVariables {
  return new Proxy(env, {
    get(target, name) {
      const value = Reflect.get(target, name) as string | undefined;
      if (typeof name === "string" && value !== undefined) {
        if (looksSecret(name)) secrets.add(name, value);
      }
      return value;
    },
  });
}

export function createProbe({
  test,
  variables,
  env,
  secrets,
  runStep,
}: ProbeContext): { probe: Probe; finish(): Promise<void> } {
  let finished = false;
  let queue: Promise<void> = Promise.resolve();
  const call =
    (name: StepName) =>
    (action: unknown, options: object = {}) => {
      const { file } = test;
      const position = callSite() ?? { file, line: 1, column: 1 };
      const result = queue.then(() => {
        if (finished) throw new Error(`เรียก p.${name} หลัง test จบแล้ว`);
        return runStep(
          { [name]: action, ...options } as unknown as Step,
          position,
        );
      });
      queue = result.catch(() => {});
      return result;
    };
  const steps = Object.fromEntries(
    stepNames.map((name) => [name, call(name)]),
  ) as unknown as ProbeSteps;
  const probe: Probe = {
    ...steps,
    get variables() {
      return variables();
    },
    env: watchSecrets(env, secrets),
    browser: test.browser,
    baseUrl: test.baseUrl,
  };
  return {
    probe,
    finish: async () => {
      let settled: Promise<void> | undefined;
      while (settled !== queue) {
        settled = queue;
        await settled;
      }
      finished = true;
    },
  };
}
