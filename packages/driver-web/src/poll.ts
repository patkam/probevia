import { setTimeout as sleep } from "node:timers/promises";
import type { StepContext, StepError } from "@probevia/core";
import { toStepError } from "./errors.js";

const intervalMs = 50;
const longestFallbackDelayMs = 2000;

export class StepClock {
  readonly #started = performance.now();
  readonly #context: StepContext;
  readonly #pageClosed: () => boolean;

  constructor(context: StepContext, pageClosed = () => false) {
    this.#context = context;
    this.#pageClosed = pageClosed;
  }

  get remainingMs(): number {
    const elapsed = performance.now() - this.#started;
    return Math.max(1, this.#context.timeoutMs - elapsed);
  }

  get mayUseFallback(): boolean {
    const elapsed = performance.now() - this.#started;
    const delay = Math.min(this.#context.timeoutMs / 4, longestFallbackDelayMs);
    return elapsed >= delay;
  }

  usedFallback(locator: string): void {
    this.#context.usedFallback(locator);
  }

  async poll(check: () => Promise<StepError | undefined>): Promise<void> {
    for (;;) {
      const problem = await check().catch(toStepError);
      if (problem === undefined) return;
      if (this.#pageClosed()) throw problem;
      if (this.#context.signal.aborted || this.remainingMs <= intervalMs) {
        throw problem.reworded(
          (message) => `${message} (รอ ${this.#context.timeoutMs} ms)`,
        );
      }
      await sleep(intervalMs);
    }
  }
}
