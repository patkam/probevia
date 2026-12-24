import {
  type Driver,
  type DriverSession,
  parseDuration,
  type SessionOptions,
  StepError,
  type WatchedSession,
  type WatchOptions,
  withinTime,
} from "@probevia/core";
import type { Browser as BrowserName, Step } from "@probevia/schema";
import type { Browser, Page } from "playwright-core";
import {
  defaultBrowser,
  isBrowserInstalled,
  missingBrowserText,
  products,
} from "./browsers.js";
import { explain } from "./errors.js";
import { NavigationGuard } from "./navigation-guard.js";
import { PageActivity } from "./page-activity.js";
import { readSnapshot, suggestLocators } from "./page-snapshot.js";
import { PageWatcher, prepareWatching } from "./recorder/watch.js";
import { openRecordedPage } from "./recording.js";
import {
  isWebSessionState,
  openSavedPage,
  readSessionState,
} from "./session-state.js";
import { StepRunner } from "./steps.js";
import { readStorage } from "./storage.js";

const openTimeoutMs = 30_000;
const closeTimeoutMs = 5000;
const loginSettleMs = 2000;
const navigationSettleMs = 1000;
const snapshotSettleMs = 2000;

async function launch(name: BrowserName, headed: boolean): Promise<Browser> {
  const { type, name: title, channel } = products[name];
  try {
    return await type.launch({
      headless: !headed,
      ...(channel ? { channel } : {}),
    });
  } catch (error) {
    throw new Error(
      isBrowserInstalled(name)
        ? `เปิด ${title} ไม่ได้: ${explain(error)}`
        : missingBrowserText(name),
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

async function openPage(
  browser: Browser,
  options: SessionOptions,
): Promise<{ page: Page; session: DriverSession }> {
  try {
    const state = isWebSessionState(options.state) ? options.state : undefined;
    const { page, downloads, finish } = await withinTime(openTimeoutMs, () =>
      openRecordedPage(
        browser,
        state ? { storageState: state.storage } : {},
        options.recording,
      ),
    ).catch((error: unknown) => {
      throw error instanceof StepError && error.problem?.kind === "timeout"
        ? new Error(
            `${products[options.browser].name} ค้างตอนเปิดหน้าใหม่ รอแล้ว ${openTimeoutMs / 1000} วินาที`,
          )
        : error;
    });
    const guard = options.refuseNavigation
      ? await NavigationGuard.install(page, options.refuseNavigation)
      : undefined;
    const activity = new PageActivity(page);
    if (state) {
      const timeoutMs = parseDuration(options.config.settings.timeout);
      await openSavedPage(page, state, timeoutMs);
    }
    const runner = new StepRunner(page, options);
    const session: DriverSession = {
      browserVersion: browser.version(),
      execute: async (step, stepContext) => {
        if ("download" in step) {
          return downloads.save(step.download, stepContext);
        }
        guard?.check(step, options.baseUrl);
        try {
          await runner.execute(step, stepContext);
        } catch (error) {
          guard?.check();
          throw error;
        }
        if (oftenLoadsData(step)) {
          activity.expectRequests();
          if (guard) await activity.settle(navigationSettleMs);
        }
        guard?.check();
      },
      screenshot: async ({ timeoutMs, settleMs, fullPage = false }) => {
        await activity.settle(settleMs);
        return page.screenshot({ timeout: timeoutMs, fullPage });
      },
      snapshot: async (snapshotOptions) => {
        await activity.settle(snapshotSettleMs);
        guard?.check();
        return readSnapshot(page, snapshotOptions);
      },
      suggestLocators: (locator, timeoutMs) =>
        suggestLocators(page, locator, timeoutMs),
      saveState: async () => {
        await settle(page, loginSettleMs);
        return readSessionState(page);
      },
      readStorage: () => readStorage(page, options.baseUrl),
      stopRecording: finish,
      close: () => browser.close(),
    };
    return { page, session };
  } catch (error) {
    await withinTime(closeTimeoutMs, () => browser.close()).catch(() => {});
    throw error;
  }
}

async function open(options: SessionOptions): Promise<DriverSession> {
  const browser = await launch(options.browser, options.headed ?? false);
  const { session } = await openPage(browser, options);
  return session;
}

async function watch(options: WatchOptions): Promise<WatchedSession> {
  await prepareWatching();
  const browser = await launch(options.browser, options.headed ?? true);
  const { page, session } = await openPage(browser, options);
  const watcher = new PageWatcher(page, options);
  try {
    await watcher.start();
  } catch (error) {
    await browser.close();
    throw error;
  }
  return watcher.extend(session);
}

export const webDriver: Driver = { defaultBrowser, open, watch };
