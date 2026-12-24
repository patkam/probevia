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
const startTimeoutMs = 5000;
const firstFrameTimeoutMs = 2000;
const closeTimeoutMs = 15_000;

export interface RecordedPage {
  context: BrowserContext;
  downloads: Downloads;
  page: Page;
  finish(): Promise<SessionRecording>;
}

const repaint = `new Promise((done) => {
  const { style } = document.documentElement;
  style.background = "#fffffe";
  requestAnimationFrame(() => requestAnimationFrame(() => {
    style.background = "";
    done();
  }));
})`;

interface Filming {
  stop(): Promise<{ file: string; startedAt: number }>;
}

async function film(page: Page, dir: string): Promise<Filming> {
  const file = join(dir, "video.webm");
  let firstFrameAt: number | undefined;
  let clockAheadMs = 0;
  let showFrame!: () => void;
  const firstFrame = new Promise<void>((done) => {
    showFrame = done;
  });
  await withinTime(startTimeoutMs, () =>
    page.screencast.start({
      path: file,
      size: windowSize,
      onFrame: ({ timestamp }) => {
        firstFrameAt ??= timestamp;
        clockAheadMs = Math.max(clockAheadMs, timestamp - Date.now());
        showFrame();
      },
    }),
  );
  const openedAt = Date.now();
  await withinTime(firstFrameTimeoutMs, () =>
    Promise.all([firstFrame, page.evaluate(repaint)]),
  ).catch(() => {});
  let stopping: Promise<void> | undefined;
  const stopOnce = () => {
    stopping ??= page.screencast.stop();
    return stopping;
  };
  const close = page.close.bind(page);
  page.close = async (options) => {
    await stopOnce().catch(() => {});
    await close(options);
  };
  return {
    async stop() {
      await stopOnce();
      return { file, startedAt: (firstFrameAt ?? openedAt) - clockAheadMs };
    },
  };
}

async function openPage(
  browser: Browser,
  options: BrowserContextOptions,
  videoDir?: string,
) {
  const context = await browser.newContext(options);
  try {
    const downloads = new Downloads(context);
    const page = await context.newPage();
    const filming = videoDir ? await film(page, videoDir) : undefined;
    return { context, downloads, page, filming };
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
      opened = await openPage(browser, withHar, recording.dir);
    } catch (error) {
      videoError = explain(error);
    }
  }
  const { context, downloads, page, filming } =
    opened ?? (await openPage(browser, withHar));
  const stopFilming = async () => {
    try {
      return await withinTime(closeTimeoutMs, async () => filming?.stop());
    } catch (error) {
      videoError = explain(error);
    }
  };
  const finish = async (): Promise<SessionRecording> => {
    const video = await stopFilming();
    let networkError: string | undefined;
    try {
      await withinTime(closeTimeoutMs, () => context.close());
    } catch (error) {
      networkError = explain(error);
    }
    return {
      ...(video ? { video } : {}),
      ...(videoError === undefined ? {} : { videoError }),
      ...(har ? (networkError === undefined ? { har } : { networkError }) : {}),
    };
  };
  return { context, downloads, page, finish };
}
