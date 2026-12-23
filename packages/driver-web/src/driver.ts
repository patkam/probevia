import {
  type Driver,
  type DriverSession,
  parseDuration,
  type SessionOptions,
} from "@probevia/core";
import type { Browser as BrowserName, Step } from "@probevia/schema";
import {
  type Browser,
  chromium,
  firefox,
  type Page,
  webkit,
} from "playwright-core";
import { explain } from "./errors.js";
import { PageActivity } from "./page-activity.js";
import { openRecordedPage } from "./recording.js";
import {
  isWebSessionState,
  openSavedPage,
  readSessionState,
} from "./session-state.js";
import { StepRunner } from "./steps.js";
import { readStorage } from "./storage.js";

const loginSettleMs = 2000;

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

async function settle(page: Page, timeout: number): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout }).catch(() => {});
}

function oftenLoadsData(step: Step): boolean {
  return (
    "click" in step || "press" in step || "select" in step || "upload" in step
  );
}

async function open(options: SessionOptions): Promise<DriverSession> {
  const browser = await launch(options.browser, options.headed ?? false);
  try {
    const state = isWebSessionState(options.state) ? options.state : undefined;
    const { page, downloads, finish } = await openRecordedPage(
      browser,
      state ? { storageState: state.storage } : {},
      options.recording,
    );
    const activity = new PageActivity(page);
    if (state) {
      const timeoutMs = parseDuration(options.config.settings.timeout);
      await openSavedPage(page, state, timeoutMs);
    }
    const runner = new StepRunner(page, options);
    return {
      execute: async (step, stepContext) => {
        if ("download" in step) {
          return downloads.save(step.download, stepContext);
        }
        await runner.execute(step, stepContext);
        if (oftenLoadsData(step)) activity.expectRequests();
      },
      screenshot: async ({ timeoutMs, settleMs }) => {
        await activity.settle(settleMs);
        return page.screenshot({ timeout: timeoutMs });
      },
      saveState: async () => {
        await settle(page, loginSettleMs);
        return readSessionState(page);
      },
      readStorage: () => readStorage(page, options.baseUrl),
      stopRecording: finish,
      close: () => browser.close(),
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export const webDriver: Driver = { open };
