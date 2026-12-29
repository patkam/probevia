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
import { Dialogs } from "./dialogs.js";
import { explain } from "./errors.js";
import { NavigationGuard } from "./navigation-guard.js";
import { PageActivity } from "./page-activity.js";
import { readSnapshot, suggestLocators } from "./page-snapshot.js";
import { StepClock } from "./poll.js";
import { PageWatcher, prepareWatching } from "./recorder/watch.js";
import { openRecordedPage } from "./recording.js";
import { installMocks } from "./request-mocks.js";
import {
  isWebSessionState,
  openSavedPage,
  readSessionState,
} from "./session-state.js";
import { StepRunner } from "./steps.js";
import { readStorage } from "./storage.js";
import { Tabs } from "./tabs.js";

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
    "click" in step ||
    "doubleClick" in step ||
    "press" in step ||
    "select" in step ||
    "upload" in step
  );
}

async function openPage(
  browser: Browser,
  options: SessionOptions,
): Promise<{ tabs: Tabs; dialogs: Dialogs; session: DriverSession }> {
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
    if (options.intercept) {
      await installMocks(page.context(), options.intercept);
    }
    const guard = options.refuseNavigation
      ? await NavigationGuard.install(page, options.refuseNavigation)
      : undefined;
    const tabs = new Tabs(page);
    const dialogs = new Dialogs(page.context());
    const activities = new WeakMap([[page, new PageActivity(page)]]);
    page.context().on("page", (opened) => {
      activities.set(opened, new PageActivity(opened));
    });
    const activityNow = () => activities.get(tabs.current) as PageActivity;
    if (state) {
      const timeoutMs = parseDuration(options.config.settings.timeout);
      await openSavedPage(page, state, timeoutMs);
    }
    const runner = new StepRunner(tabs, options);
    const session: DriverSession = {
      browserVersion: browser.version(),
      execute: async (step, stepContext) => {
        if ("download" in step) {
          return downloads.save(step.download, stepContext);
        }
        if ("dialog" in step) return dialogs.expect(step.dialog);
        guard?.check(step, options.baseUrl);
        const clock = new StepClock(stepContext);
        try {
          await runner.execute(step, stepContext);
          await dialogs.answered(clock);
        } catch (error) {
          dialogs.forget();
          guard?.check();
          throw error;
        }
        if (oftenLoadsData(step)) {
          activityNow().expectRequests();
          if (guard) await activityNow().settle(navigationSettleMs);
        }
        guard?.check();
      },
      screenshot: async ({ timeoutMs, settleMs, fullPage = false }) => {
        await activityNow().settle(settleMs);
        return tabs.current.screenshot({ timeout: timeoutMs, fullPage });
      },
      snapshot: async (snapshotOptions) => {
        await activityNow().settle(snapshotSettleMs);
        guard?.check();
        return readSnapshot(tabs.current, snapshotOptions);
      },
      suggestLocators: (locator, timeoutMs) =>
        suggestLocators(tabs.current, locator, timeoutMs),
      saveState: async () => {
        await settle(tabs.current, loginSettleMs);
        return readSessionState(tabs.current);
      },
      readStorage: () => readStorage(tabs.current, options.baseUrl),
      stopRecording: finish,
      close: () => browser.close(),
    };
    return { tabs, dialogs, session };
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
  const { tabs, dialogs, session } = await openPage(browser, options);
  const watcher = new PageWatcher(tabs, dialogs, options);
  try {
    await watcher.start();
  } catch (error) {
    await browser.close();
    throw error;
  }
  return watcher.extend(session);
}

export const webDriver: Driver = { defaultBrowser, open, watch };
