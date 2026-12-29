import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  parseDuration,
  type SessionOptions,
  type StepContext,
  StepError,
} from "@probevia/core";
import {
  type Locator,
  type Step,
  type StepActions,
  stepNameOf,
} from "@probevia/schema";
import type { Page, Locator as PageLocator } from "playwright-core";
import { explain, toStepError } from "./errors.js";
import { expectVisibility, runExpect } from "./expect.js";
import { find, targetOf } from "./locate.js";
import { isPasswordField } from "./page-snapshot.js";
import { StepClock } from "./poll.js";
import { readValue } from "./read-value.js";
import { runStorage } from "./storage.js";
import type { Tabs } from "./tabs.js";

type Act = (element: PageLocator, timeout: number) => Promise<unknown>;

const listOf = (value: string | string[]) =>
  Array.isArray(value) ? value : [value];

const actionStarted = /performing (?:dbl)?click action|elementHandle\.press\(/;

export class StepRunner {
  readonly #tabs: Tabs;
  readonly #options: SessionOptions;

  constructor(tabs: Tabs, options: SessionOptions) {
    this.#tabs = tabs;
    this.#options = options;
  }

  get #page(): Page {
    return this.#tabs.current;
  }

  async execute(step: Step, context: StepContext): Promise<void> {
    let page = this.#page;
    const clock = new StepClock(context, () => page.isClosed());
    for (;;) {
      try {
        return await this.#run(step, page, clock, context);
      } catch (error) {
        if (!(await this.#tabs.wentOnWithout(page, error))) throw error;
        page = this.#page;
      }
    }
  }

  async #run(
    step: Step,
    page: Page,
    clock: StepClock,
    context: StepContext,
  ): Promise<void> {
    if ("goto" in step) return this.#goto(step.goto, clock);
    if ("click" in step) {
      return this.#act(step.click, clock, (element, timeout) =>
        element.click({ timeout }),
      );
    }
    if ("doubleClick" in step) {
      return this.#act(step.doubleClick, clock, (element, timeout) =>
        element.dblclick({ timeout }),
      );
    }
    if ("hover" in step) {
      return this.#act(step.hover, clock, (element, timeout) =>
        element.hover({ timeout }),
      );
    }
    if ("type" in step) {
      const { into, text } = step.type;
      return this.#act(into, clock, async (element, timeout) => {
        await element.fill(text, { timeout });
        if (context.typedPassword && (await isPasswordField(element))) {
          context.typedPassword(text);
        }
      });
    }
    if ("press" in step) return this.#press(step.press, clock);
    if ("select" in step) {
      const { from, option } = step.select;
      return this.#act(from, clock, (element, timeout) =>
        element.selectOption(option, { timeout }),
      );
    }
    if ("upload" in step) return this.#upload(step.upload, clock);
    if ("tab" in step) return this.#tabs.run(step.tab, clock);
    if ("read" in step) {
      return readValue(page, step.read, clock, context.saveValue);
    }
    if ("expect" in step) {
      return runExpect(page, step.expect, clock, this.#options.baseUrl);
    }
    if ("storage" in step) {
      return runStorage(page, step.storage, clock, this.#options.baseUrl);
    }
    if ("wait" in step) {
      if (typeof step.wait === "string") {
        await sleep(parseDuration(step.wait), undefined, {
          signal: context.signal,
        });
        return;
      }
      const { for: locator, state = "visible" } = step.wait;
      return expectVisibility(targetOf(page, locator), state, clock);
    }
    if ("screenshot" in step) {
      return this.#screenshot(step.screenshot, clock, context.attachScreenshot);
    }
    throw new Error(`step "${stepNameOf(step)}" ยัง run ไม่ได้ในเวอร์ชันนี้`);
  }

  async #act(locator: Locator, clock: StepClock, act: Act): Promise<void> {
    const page = this.#page;
    const { description, element } = await find(targetOf(page, locator), clock);
    try {
      await act(element, clock.remainingMs);
    } catch (error) {
      const started = actionStarted.test(String(error));
      if (started && (await this.#tabs.wentOnWithout(page, error))) return;
      throw toStepError(error).reworded(
        (message) => `${description}: ${message}`,
      );
    }
  }

  async #goto(path: string, clock: StepClock): Promise<void> {
    const url = new URL(path, this.#options.baseUrl).href;
    try {
      await this.#page.goto(url, { timeout: clock.remainingMs });
    } catch (error) {
      throw new StepError(`เปิด ${url} ไม่ได้: ${explain(error)}`, {
        kind: "unreachable",
        expected: url,
      });
    }
  }

  async #press(press: StepActions["press"], clock: StepClock): Promise<void> {
    const { key, into } = typeof press === "string" ? { key: press } : press;
    if (into) {
      return this.#act(into, clock, (element, timeout) =>
        element.press(key, { timeout }),
      );
    }
    const page = this.#page;
    try {
      await page.keyboard.press(key);
    } catch (error) {
      if (await this.#tabs.wentOnWithout(page, error)) return;
      throw new Error(`กด ${key} ไม่ได้: ${explain(error)}`);
    }
  }

  async #upload(
    { into, files }: StepActions["upload"],
    clock: StepClock,
  ): Promise<void> {
    const paths = listOf(files).map((file) =>
      resolve(this.#options.config.root, file),
    );
    for (const path of paths) {
      await access(path).catch(() => {
        throw new Error(`ไม่พบไฟล์ ${path}`);
      });
    }
    return this.#act(into, clock, (element, timeout) =>
      element.setInputFiles(paths, { timeout }),
    );
  }

  async #screenshot(
    screenshot: StepActions["screenshot"],
    clock: StepClock,
    attach: StepContext["attachScreenshot"],
  ): Promise<void> {
    const options =
      typeof screenshot === "string" ? { name: screenshot } : screenshot;
    if ("element" in options) {
      return this.#act(options.element, clock, async (element, timeout) =>
        attach(options.name, await element.screenshot({ timeout })),
      );
    }
    const png = await this.#page.screenshot({
      fullPage: options.area === "fullPage",
      timeout: clock.remainingMs,
    });
    await attach(options.name, png);
  }
}
