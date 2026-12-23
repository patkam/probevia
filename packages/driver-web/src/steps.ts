import { access, mkdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  parseDuration,
  type SessionOptions,
  type StepContext,
} from "@probevia/core";
import {
  type Locator,
  type Step,
  type StepActions,
  stepNameOf,
} from "@probevia/schema";
import type { Page, Locator as PageLocator } from "playwright-core";
import { explain } from "./errors.js";
import { expectVisibility, runExpect } from "./expect.js";
import { find, targetOf } from "./locate.js";
import { StepClock } from "./poll.js";

type Act = (element: PageLocator, timeout: number) => Promise<unknown>;

const listOf = (value: string | string[]) =>
  Array.isArray(value) ? value : [value];

const safeFileName = (name: string) =>
  name.replace(/[<>:"/\\|?*\p{Cc}]/gu, "-").replace(/[. ]+$/, "") || "-";

export class StepRunner {
  readonly #page: Page;
  readonly #options: SessionOptions;
  #screenshots = 0;

  constructor(page: Page, options: SessionOptions) {
    this.#page = page;
    this.#options = options;
  }

  async execute(step: Step, context: StepContext): Promise<void> {
    const page = this.#page;
    const clock = new StepClock(context);
    if ("goto" in step) return this.#goto(step.goto, clock);
    if ("click" in step) {
      return this.#act(step.click, clock, (element, timeout) =>
        element.click({ timeout }),
      );
    }
    if ("hover" in step) {
      return this.#act(step.hover, clock, (element, timeout) =>
        element.hover({ timeout }),
      );
    }
    if ("type" in step) {
      const { into, text } = step.type;
      return this.#act(into, clock, (element, timeout) =>
        element.fill(text, { timeout }),
      );
    }
    if ("press" in step) return this.#press(step.press, clock);
    if ("select" in step) {
      const { from, option } = step.select;
      return this.#act(from, clock, (element, timeout) =>
        element.selectOption(option, { timeout }),
      );
    }
    if ("upload" in step) return this.#upload(step.upload, clock);
    if ("expect" in step) {
      return runExpect(page, step.expect, clock, this.#options.baseUrl);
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
    if ("screenshot" in step) return this.#screenshot(step.screenshot, clock);
    throw new Error(`step "${stepNameOf(step)}" ยัง run ไม่ได้ในเวอร์ชันนี้`);
  }

  async #act(locator: Locator, clock: StepClock, act: Act): Promise<void> {
    const { description, element } = await find(
      targetOf(this.#page, locator),
      clock,
    );
    try {
      await act(element, clock.remainingMs);
    } catch (error) {
      throw new Error(`${description}: ${explain(error)}`);
    }
  }

  async #goto(path: string, clock: StepClock): Promise<void> {
    const url = new URL(path, this.#options.baseUrl).href;
    try {
      await this.#page.goto(url, { timeout: clock.remainingMs });
    } catch (error) {
      throw new Error(`เปิด ${url} ไม่ได้: ${explain(error)}`);
    }
  }

  async #press(press: StepActions["press"], clock: StepClock): Promise<void> {
    const { key, into } = typeof press === "string" ? { key: press } : press;
    if (into) {
      return this.#act(into, clock, (element, timeout) =>
        element.press(key, { timeout }),
      );
    }
    try {
      await this.#page.keyboard.press(key);
    } catch (error) {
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
  ): Promise<void> {
    const options =
      typeof screenshot === "string" ? { name: screenshot } : screenshot;
    const { config, testFile, browser } = this.#options;
    const folder = join(
      config.settings.resultsDir,
      "screenshots",
      safeFileName(basename(testFile, ".probe.yaml")),
      browser,
    );
    await mkdir(folder, { recursive: true });
    this.#screenshots += 1;
    const order = String(this.#screenshots).padStart(2, "0");
    const path = join(folder, `${order}-${safeFileName(options.name)}.png`);
    if ("element" in options) {
      return this.#act(options.element, clock, (element, timeout) =>
        element.screenshot({ path, timeout }),
      );
    }
    await this.#page.screenshot({
      path,
      fullPage: options.area === "fullPage",
      timeout: clock.remainingMs,
    });
  }
}
