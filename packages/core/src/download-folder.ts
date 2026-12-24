import { mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { safeFileName } from "./file-names.js";
import type { RunFolder } from "./run-folder.js";
import type { SavedDownload } from "./run-results.js";

export class DownloadFolder {
  readonly #run: RunFolder;
  readonly #path: string;

  constructor(run: RunFolder, name: string) {
    this.#run = run;
    this.#path = `assets/downloads/${name}`;
  }

  async save(
    stepNumber: number,
    name: string,
    write: (file: string) => Promise<void>,
  ): Promise<SavedDownload & { file: string }> {
    const order = String(stepNumber).padStart(2, "0");
    const path = `${this.#path}/${order}-${safeFileName(name)}`;
    const file = join(this.#run.dir, path);
    await mkdir(join(this.#run.dir, this.#path), { recursive: true });
    await write(file);
    const { size } = await stat(file);
    return { name, path, size, file };
  }

  async clear(): Promise<void> {
    await rm(join(this.#run.dir, this.#path), { recursive: true, force: true });
  }
}
