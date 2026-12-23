import { join } from "node:path";
import {
  type RecordingOptions,
  type SessionRecording,
  withinTime,
} from "@probevia/core";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "playwright-core";
import { Downloads } from "./downloads.js";
import { explain } from "./errors.js";

const windowSize = { width: 1280, height: 720 };
const closeTimeoutMs = 15_000;

export interface RecordedPage {
  context: BrowserContext;
  downloads: Downloads;
  page: Page;
  finish(): Promise<SessionRecording>;
}

async function openPage(browser: Browser, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  try {
    const downloads = new Downloads(context);
    const page = await context.newPage();
    return { context, downloads, page, startedAt: Date.now() };
  } catch (error) {
    await Promise.allSettled([context.close()]);
    throw error;
  }
}

export async function openRecordedPage(
  browser: Browser,
  options: BrowserContextOptions,
  recording: RecordingOptions | undefined,
): Promise<RecordedPage> {
  const har = recording?.network
    ? join(recording.dir, "network.har")
    : undefined;
  const withHar: BrowserContextOptions = {
    ...options,
    viewport: windowSize,
    ...(har
      ? { recordHar: { path: har, mode: "full", content: "embed" } }
      : {}),
  };
  let videoError: string | undefined;
  let opened: Awaited<ReturnType<typeof openPage>> | undefined;
  if (recording?.video) {
    try {
      opened = await openPage(browser, {
        ...withHar,
        recordVideo: { dir: recording.dir, size: windowSize },
      });
    } catch (error) {
      videoError = explain(error);
    }
  }
  const filmed = opened !== undefined;
  const { context, downloads, page, startedAt } =
    opened ?? (await openPage(browser, withHar));
  const finish = async (): Promise<SessionRecording> => {
    const video = filmed ? page.video() : null;
    try {
      await withinTime(closeTimeoutMs, () => context.close());
    } catch (error) {
      const reason = explain(error);
      return {
        ...(recording?.video ? { videoError: videoError ?? reason } : {}),
        ...(har ? { networkError: reason } : {}),
      };
    }
    return {
      ...(video ? { video: { file: await video.path(), startedAt } } : {}),
      ...(videoError === undefined ? {} : { videoError }),
      ...(har ? { har } : {}),
    };
  };
  return { context, downloads, page, finish };
}
