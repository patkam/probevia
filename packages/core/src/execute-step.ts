import type { Step } from "@probevia/schema";
import type { DriverSession, StepContext } from "./driver.js";
import { runFileStep } from "./file-step.js";
import { runShellStep, type ShellContext } from "./shell-step.js";

export type ExecuteContext = StepContext & ShellContext;

export async function executeStep(
  step: Step,
  session: DriverSession,
  context: ExecuteContext,
): Promise<void> {
  if ("file" in step) return runFileStep(step.file, context);
  if ("shell" in step) return runShellStep(step.shell, context);
  return session.execute(step, context);
}
