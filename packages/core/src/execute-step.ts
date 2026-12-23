import type { Step } from "@probevia/schema";
import type { DriverSession, StepContext } from "./driver.js";
import { runFileStep } from "./file-step.js";

export interface ExecuteContext extends StepContext {
  root: string;
}

export async function executeStep(
  step: Step,
  session: DriverSession,
  { root, ...context }: ExecuteContext,
): Promise<void> {
  if ("file" in step) return runFileStep(step.file, { ...context, root });
  return session.execute(step, context);
}
