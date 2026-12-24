import { setTimeout as sleep } from "node:timers/promises";
import { StepError } from "@probevia/core";
import type { StepActions } from "@probevia/schema";
import type { Page } from "playwright-core";
import type { StepClock } from "./poll.js";

const closeEventTimeoutMs = 1000;
const closeEventIntervalMs = 20;

export class Tabs {
  #pages: Page[];
  #visited: Page[];

  constructor(first: Page) {
    this.#pages = [first];
    this.#visited = [first];
    first.context().on("page", (page) => this.#pages.push(page));
  }

  get open(): Page[] {
    this.#pages = this.#pages.filter((page) => !page.isClosed());
    return this.#pages;
  }

  get current(): Page {
    const last = this.#visited.findLast((page) => !page.isClosed());
    return last ?? this.open[0] ?? (this.#visited.at(-1) as Page);
  }

  async wentOnWithout(page: Page, error: unknown): Promise<boolean> {
    const waitUntil = performance.now() + closeEventTimeoutMs;
    const saysClosed = /closed/i.test(String(error));
    while (saysClosed && !page.isClosed() && performance.now() < waitUntil) {
      await sleep(closeEventIntervalMs);
    }
    return page.isClosed() && this.open.length > 0;
  }

  visit(page: Page): void {
    this.#visited = [...this.#visited.filter((other) => other !== page), page];
  }

  async run(tab: StepActions["tab"], clock: StepClock): Promise<void> {
    if (tab === "close") return this.#close();
    await clock.poll(async () => {
      const page = this.open[tab - 1];
      if (page) {
        this.visit(page);
        return undefined;
      }
      return new StepError(`ไม่มีแท็บที่ ${tab} ตอนนี้เปิดอยู่ ${this.open.length} แท็บ`);
    });
    await this.#show();
  }

  async #show(): Promise<void> {
    await this.current.bringToFront().catch(() => {});
  }

  async #close(): Promise<void> {
    if (this.open.length < 2) {
      throw new StepError("ปิดแท็บนี้ไม่ได้ เพราะเหลือแท็บเดียว");
    }
    await this.current.close();
    await this.#show();
  }
}
