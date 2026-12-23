import { setTimeout as sleep } from "node:timers/promises";
import type { Page, Request } from "playwright-core";

const quietMs = 50;
const checkEveryMs = 10;

export class PageActivity {
  readonly #pending = new Set<Request>();
  #changedAt = Number.NEGATIVE_INFINITY;

  constructor(page: Page) {
    page.on("request", (request) => {
      this.#pending.add(request);
      this.#changedAt = performance.now();
    });
    const done = (request: Request) => {
      if (this.#pending.delete(request)) this.#changedAt = performance.now();
    };
    page.on("requestfinished", done);
    page.on("requestfailed", done);
  }

  expectRequests(): void {
    this.#changedAt = performance.now();
  }

  async settle(timeoutMs: number): Promise<void> {
    const deadline = performance.now() + timeoutMs;
    while (!this.#isQuiet() && performance.now() < deadline) {
      await sleep(checkEveryMs);
    }
    this.#pending.clear();
  }

  #isQuiet(): boolean {
    return (
      this.#pending.size === 0 && performance.now() - this.#changedAt >= quietMs
    );
  }
}
