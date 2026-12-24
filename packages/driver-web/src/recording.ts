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
import { provideFfmpeg } from "./browsers.js";
import { Downloads } from "./downloads.js";
import { explain } from "./errors.js";

const windowSize = { width: 1280, height: 720 };
const firstFrameTimeoutMs = 5000;
const closeTimeoutMs = 15_000;

export interface RecordedPage {
  context: BrowserContext;
  downloads: Downloads;
  page: Page;
  finish(): Promise<SessionRecording>;
}

async function watchFirstFrame(page: Page): Promise<() => number> {
  let startedAt: number | undefined;
  const openedAt = Date.now();
  try {
    await withinTime(firstFrameTimeoutMs, () =>
      page.screencast.start({
        size: windowSize,
        onFrame: ({ timestamp }) => {
          if (startedAt !== undefined) return;
          startedAt = timestamp;
          page.screencast.stop().catch(() => {});
        },
      }),
    );
  } catch {
    return () => openedAt;
  }
  return () => startedAt ?? openedAt;
}

async function openPage(browser: Browser, options: BrowserContextOptions) {
  const context = await browser.newContext(options);
  try {
    const downloads = new Downloads(context);
    const page = await context.newPage();
    const videoStart = options.recordVideo
      ? await watchFirstFrame(page)
      : undefined;
    return { context, downloads, page, videoStart };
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
      await provideFfmpeg();
      opened = await openPage(browser, {
        ...withHar,
        recordVideo: { dir: recording.dir, size: windowSize },
      });
    } catch (error) {
      videoError = explain(error);
    }
  }
  const { context, downloads, page, videoStart } =
    opened ?? (await openPage(browser, withHar));
  const finish = async (): Promise<SessionRecording> => {
    const video = videoStart ? page.video() : null;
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
      ...(video && videoStart
        ? { video: { file: await video.path(), startedAt: videoStart() } }
        : {}),
      ...(videoError === undefined ? {} : { videoError }),
      ...(har ? { har } : {}),
    };
  };
  return { context, downloads, page, finish };
}
