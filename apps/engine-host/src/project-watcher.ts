import { type FSWatcher, watch } from "node:fs";

const relevant =
  /(\.probe\.(yaml|ts)|\.flow\.yaml|probevia\.config\.yaml|results\.json|(^|[\\/])pools[\\/][^\\/]+[\\/][^\\/]+\.csv|(^|[\\/])\.env(\.[\w-]+)?|(^|[\\/])[^.\\/]+)$/;
const ignored = /(^|[\\/])(node_modules|\.git)([\\/]|$)/;
const settleMs = 200;

export class ProjectWatcher {
  readonly #changed: (path: string) => void;
  #watcher: FSWatcher | undefined;
  #timer: NodeJS.Timeout | undefined;

  constructor(changed: (path: string) => void) {
    this.#changed = changed;
  }

  watch(path: string | null): void {
    this.stop();
    if (path === null) return;
    const report = () => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#changed(path), settleMs);
    };
    try {
      this.#watcher = watch(path, { recursive: true }, (_type, name) => {
        if (name !== null && (ignored.test(name) || !relevant.test(name))) {
          return;
        }
        report();
      });
      this.#watcher.on("error", () => {
        this.#watcher?.close();
        report();
      });
    } catch {
      return;
    }
  }

  stop(): void {
    clearTimeout(this.#timer);
    this.#watcher?.close();
    this.#watcher = undefined;
  }
}
