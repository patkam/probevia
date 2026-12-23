import { setTimeout as sleep } from "node:timers/promises";
import type { StepContext } from "@probevia/core";
import { explain } from "./errors.js";

const intervalMs = 50;
const longestFallbackDelayMs = 2000;

export class StepClock {
  readonly #started = performance.now();
  readonly #context: StepContext;

  constructor(context: StepContext) {
    this.#context = context;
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

  async poll(check: () => Promise<string | undefined>): Promise<void> {
    for (;;) {
      const problem = await check().catch(explain);
      if (problem === undefined) return;
      if (this.#context.signal.aborted || this.remainingMs <= intervalMs) {
        throw new Error(`${problem} (รอ ${this.#context.timeoutMs} ms)`);
      }
      await sleep(intervalMs);
    }
  }
}
