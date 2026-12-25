import type { Step } from "@probevia/schema";
import type { DriverSession, StepContext } from "./driver.js";
import { runFileStep } from "./file-step.js";
import { runShellStep, type ShellContext } from "./shell-step.js";
import type { ExpectMockContext, TestMocks } from "./test-mocks.js";

export type ExecuteContext = StepContext &
  ShellContext & { mocks: TestMocks | undefined };

const noMocks =
  "step mock และ expectMock ใช้ได้เมื่อเปิดใช้ mockvia ใน probevia.config.yaml";

export function isMockStep(step: Step): boolean {
  return "mock" in step || "expectMock" in step;
}

export async function runMockStep(
  step: Step,
  mocks: TestMocks | undefined,
  context: ExpectMockContext,
): Promise<void> {
  if (!mocks) throw new Error(noMocks);
  return mocks.run(step, context);
}

export async function executeStep(
  step: Step,
  session: DriverSession,
  context: ExecuteContext,
): Promise<void> {
  if ("file" in step) return runFileStep(step.file, context);
  if ("shell" in step) return runShellStep(step.shell, context);
  if (isMockStep(step)) return runMockStep(step, context.mocks, context);
  return session.execute(step, context);
}
