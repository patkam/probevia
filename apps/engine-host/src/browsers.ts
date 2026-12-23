import type {
  BrowserDownload,
  BrowserState,
  EngineEvent,
} from "@probevia/protocol";
import {
  type Browser,
  browserSchema,
  type DownloadableBrowser,
} from "@probevia/schema";

export type DownloadBrowser = (
  browser: DownloadableBrowser,
  options: {
    signal: AbortSignal;
    onProgress(progress: BrowserDownload): void;
  },
) => Promise<boolean>;

interface Download {
  controller: AbortController;
  progress: BrowserDownload;
}

export interface BrowserTools {
  isBrowserInstalled(browser: Browser): boolean;
  downloadBrowser: DownloadBrowser;
}

export class BrowserDownloads {
  readonly #tools: BrowserTools;
  readonly #send: (event: EngineEvent) => void;
  readonly #running = new Map<Browser, Download>();

  constructor(tools: BrowserTools, send: (event: EngineEvent) => void) {
    this.#tools = tools;
    this.#send = send;
  }

  list(): BrowserState[] {
    return browserSchema.options.map((browser) => {
      const download = this.#running.get(browser);
      return {
        browser,
        installed: !download && this.#tools.isBrowserInstalled(browser),
        ...(download ? { downloading: download.progress } : {}),
      };
    });
  }

  start(browser: DownloadableBrowser): void {
    if (!this.#running.has(browser)) void this.#download(browser);
  }

  cancel(browser: DownloadableBrowser): void {
    this.#running.get(browser)?.controller.abort();
  }

  async #download(browser: DownloadableBrowser): Promise<void> {
    const download: Download = {
      controller: new AbortController(),
      progress: { file: 1, percent: 0, megabytes: 0 },
    };
    this.#running.set(browser, download);
    const { signal } = download.controller;
    const ok = await this.#tools
      .downloadBrowser(browser, {
        signal,
        onProgress: (progress) => {
          download.progress = progress;
          this.#send({ type: "browserProgress", browser, progress });
        },
      })
      .catch(() => false);
    this.#running.delete(browser);
    this.#send({
      type: "browserInstalled",
      browser,
      ok,
      cancelled: !ok && signal.aborted,
    });
  }
}
