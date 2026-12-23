import type { Driver, DriverSession, SessionOptions } from "@probevia/core";
import type { Browser as BrowserName } from "@probevia/schema";
import { type Browser, chromium, firefox, webkit } from "playwright-core";
import { explain } from "./errors.js";
import { PageActivity } from "./page-activity.js";
import { StepRunner } from "./steps.js";

const browserTypes = { chromium, firefox, webkit };

async function launch(name: BrowserName, headed: boolean): Promise<Browser> {
  try {
    return await browserTypes[name].launch({ headless: !headed });
  } catch (error) {
    const missing = String(error).includes("Executable doesn't exist");
    throw new Error(
      missing
        ? `ยังไม่ได้ลง ${name} ให้ run คำสั่ง probevia install-browsers ${name}`
        : `เปิด ${name} ไม่ได้: ${explain(error)}`,
    );
  }
}

async function open(options: SessionOptions): Promise<DriverSession> {
  const browser = await launch(options.browser, options.headed ?? false);
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const activity = new PageActivity(page);
    const runner = new StepRunner(page, options);
    return {
      execute: (step, stepContext) => runner.execute(step, stepContext),
      screenshot: async ({ timeoutMs, settleMs }) => {
        await activity.settle(settleMs);
        return page.screenshot({ timeout: timeoutMs });
      },
      close: () => browser.close(),
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export const webDriver: Driver = { open };
