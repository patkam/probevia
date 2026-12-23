import type { BrowserContext, Page } from "playwright-core";
import { notOpened, visitEmptyPage } from "./storage.js";

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

interface WebSessionState {
  storage: StorageState;
  url: string;
  sessionStorage: Record<string, string>;
}

export function isWebSessionState(state: unknown): state is WebSessionState {
  return state !== null && typeof state === "object" && "storage" in state;
}

export async function readSessionState(page: Page): Promise<WebSessionState> {
  const url = page.url();
  return {
    storage: await page.context().storageState({ indexedDB: true }),
    url,
    sessionStorage:
      url === notOpened
        ? {}
        : await page.evaluate<Record<string, string>>(
            "({ ...sessionStorage })",
          ),
  };
}

export async function openSavedPage(
  page: Page,
  { url, sessionStorage }: WebSessionState,
  timeoutMs: number,
): Promise<void> {
  if (url === notOpened) return;
  if (Object.keys(sessionStorage).length > 0) {
    const values = JSON.stringify(sessionStorage);
    await visitEmptyPage(page, url, { remainingMs: timeoutMs }, () =>
      page.evaluate(`void Object.assign(sessionStorage, ${values})`),
    );
  }
  await page.goto(url, { timeout: timeoutMs });
}
