import { type StepContext, StepError } from "@probevia/core";
import type { BrowserContext, Download } from "playwright-core";
import { explain } from "./errors.js";
import { StepClock } from "./poll.js";

export class Downloads {
  readonly #waiting: Download[] = [];

  constructor(context: BrowserContext) {
    context.on("page", (page) => {
      page.on("download", (download) => this.#waiting.push(download));
    });
  }

  async save(name: string, context: StepContext): Promise<void> {
    await new StepClock(context).poll(async () =>
      this.#waiting.length > 0
        ? undefined
        : new StepError("ไม่มีไฟล์ที่ดาวน์โหลดจาก step ก่อนหน้า"),
    );
    const download = this.#waiting.shift() as Download;
    const { signal, timeoutMs } = context;
    const cancel = () => Promise.allSettled([download.cancel()]);
    signal.addEventListener("abort", cancel);
    try {
      await context.saveDownload(name, (file) => download.saveAs(file));
    } catch (error) {
      const reason = signal.aborted
        ? `ไม่เสร็จใน ${timeoutMs} ms`
        : `ไม่สำเร็จ: ${explain(error)}`;
      throw new Error(`ดาวน์โหลด "${download.suggestedFilename()}" ${reason}`);
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
}
