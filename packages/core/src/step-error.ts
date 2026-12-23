import type { StepProblem } from "@probevia/schema";

export class StepError extends Error {
  readonly problem: StepProblem | undefined;

  constructor(message: string, problem?: StepProblem) {
    super(message);
    this.problem = problem;
  }

  reworded(say: (message: string) => string): StepError {
    return new StepError(say(this.message), this.problem);
  }
}
