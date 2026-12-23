import type { StepResult } from "./run-results.js";

const shareWithinMs = 50;

export interface FinishedStep {
  number: number;
  result: StepResult;
  photoName?: string;
}

export interface StepRecorderOptions {
  photograph(settle: boolean): Promise<Uint8Array>;
  attach(step: FinishedStep, png: Uint8Array): Promise<void>;
  record(result: StepResult): void;
  explain(error: unknown): string;
}

export class StepRecorder {
  readonly #options: StepRecorderOptions;
  #waiting: FinishedStep[] = [];
  #timer: NodeJS.Timeout | undefined;
  #working = Promise.resolve();

  constructor(options: StepRecorderOptions) {
    this.#options = options;
  }

  add(step: FinishedStep): void {
    clearTimeout(this.#timer);
    this.#waiting.push(step);
    this.#timer = setTimeout(() => {
      this.flush().catch(() => {});
    }, shareWithinMs);
  }

  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#working = this.#working.then(() => this.#recordWaiting());
    return this.#working;
  }

  async #recordWaiting(): Promise<void> {
    const steps = this.#waiting;
    this.#waiting = [];
    const pictured = steps.filter(({ photoName }) => photoName !== undefined);
    if (pictured.length > 0) await this.#picture(pictured);
    for (const { result } of steps) this.#options.record(result);
  }

  async #picture(steps: FinishedStep[]): Promise<void> {
    const { photograph, attach, explain } = this.#options;
    const settle = steps.every(({ result }) => result.status === "passed");
    try {
      const png = await photograph(settle);
      for (const step of steps) await attach(step, png);
    } catch (error) {
      for (const { result } of steps) {
        if (result.screenshots.length === 0) {
          result.screenshotError = explain(error);
        }
      }
    }
  }
}
