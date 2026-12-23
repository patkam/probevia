import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type RunFolder, safeFileName } from "./run-folder.js";

export class ScreenshotFolder {
  readonly #run: RunFolder;
  readonly #path: string;

  constructor(run: RunFolder, name: string) {
    this.#run = run;
    this.#path = `assets/${name}`;
  }

  async save(
    stepNumber: number,
    name: string,
    png: Uint8Array,
  ): Promise<string> {
    const order = String(stepNumber).padStart(2, "0");
    const path = `${this.#path}/${order}-${safeFileName(name)}.png`;
    await mkdir(join(this.#run.dir, this.#path), { recursive: true });
    await writeFile(join(this.#run.dir, path), png);
    return path;
  }

  async clear(): Promise<void> {
    await rm(join(this.#run.dir, this.#path), { recursive: true, force: true });
  }
}
