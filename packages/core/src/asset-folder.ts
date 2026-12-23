import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { safeFileName } from "./file-names.js";
import type { RunFolder } from "./run-folder.js";

export class AssetFolder {
  readonly #run: RunFolder;
  readonly #path: string;

  constructor(run: RunFolder, name: string) {
    this.#run = run;
    this.#path = `assets/${name}`;
  }

  async saveScreenshot(
    stepNumber: number,
    name: string,
    png: Uint8Array,
  ): Promise<string> {
    const order = String(stepNumber).padStart(2, "0");
    return this.save(`${order}-${safeFileName(name)}.png`, png);
  }

  async save(name: string, content: string | Uint8Array): Promise<string> {
    const { path, file } = await this.#prepare(name);
    await writeFile(file, content);
    return path;
  }

  async copy(name: string, source: string): Promise<string> {
    const { path, file } = await this.#prepare(name);
    await copyFile(source, file);
    return path;
  }

  async clear(): Promise<void> {
    await rm(join(this.#run.dir, this.#path), { recursive: true, force: true });
  }

  async #prepare(name: string): Promise<{ path: string; file: string }> {
    await mkdir(join(this.#run.dir, this.#path), { recursive: true });
    const path = `${this.#path}/${name}`;
    return { path, file: join(this.#run.dir, path) };
  }
}
