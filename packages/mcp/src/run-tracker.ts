import { EventEmitter } from "node:events";
import {
  type Driver,
  type PreparedRun,
  ProbeviaError,
  type RunEvents,
  type RunFolder,
  run,
} from "@probevia/core";
import { writeReports } from "@probevia/reporter";
import type { ToolCall } from "./tool.js";
import type { Workspace } from "./workspace.js";

const refusedShell =
  "AI ผ่าน MCP สั่ง step shell ไม่ได้ ให้คน run test นี้ด้วย probevia run";

export interface ActiveRun {
  id: string;
  progress: string;
  finished: boolean;
  done: Promise<void>;
}

export class RunTracker {
  readonly #workspace: Workspace;
  readonly #driver: Driver;
  readonly #waitMs: number;
  readonly #closed = Promise.withResolvers<void>();
  #active: ActiveRun | undefined;
  #starting = false;

  constructor(workspace: Workspace, driver: Driver, waitMs: number) {
    this.#workspace = workspace;
    this.#driver = driver;
    this.#waitMs = waitMs;
  }

  find(id: string): ActiveRun | undefined {
    return this.#active?.id === id ? this.#active : undefined;
  }

  close(): void {
    this.#closed.resolve();
  }

  async start(prepare: () => Promise<PreparedRun>): Promise<ActiveRun> {
    if (this.#starting || (this.#active && !this.#active.finished)) {
      throw new ProbeviaError({
        message: `มีการ run อยู่แล้ว${this.#active ? ` (${this.#active.id})` : ""} รอให้จบก่อนแล้วค่อยสั่งใหม่`,
      });
    }
    this.#starting = true;
    try {
      return await this.#launch(await prepare());
    } finally {
      this.#starting = false;
    }
  }

  async wait(active: ActiveRun, call: ToolCall): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const expired = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.#waitMs);
    });
    let reported = "";
    const report = () => {
      if (reported === active.progress) return;
      reported = active.progress;
      call.progress(reported).catch(() => {});
    };
    report();
    const ticker = setInterval(report, 250);
    try {
      await Promise.race([active.done, expired, this.#closed.promise]);
      return active.finished;
    } finally {
      clearTimeout(timer);
      clearInterval(ticker);
    }
  }

  async #launch(prepared: PreparedRun): Promise<ActiveRun> {
    const { project, tests } = prepared;
    const events: RunEvents = new EventEmitter();
    const started = Promise.withResolvers<RunFolder>();
    events.once("runStart", started.resolve);
    const active: ActiveRun = {
      id: "",
      progress: `เริ่ม run ${tests.length} test`,
      finished: false,
      done: Promise.resolve(),
    };
    let count = 0;
    let steps = 0;
    const describe = (name: string) => {
      active.progress = `test ${count} จาก ${tests.length}: ${this.#workspace.secrets.mask(name)} (${steps} step)`;
    };
    events.on("testStart", ({ name }) => {
      count += 1;
      steps = 0;
      describe(name);
    });
    events.on("stepEnd", (_step, { name }) => {
      steps += 1;
      describe(name);
    });
    const work = run(prepared, this.#driver, {
      events,
      source: "mcp",
      refuseNavigation: (url) => this.#workspace.refuse(project, url),
      refuseStep: (step) => ("shell" in step ? refusedShell : undefined),
    }).then((result) =>
      writeReports(prepared, result, { cwd: project.config.root }),
    );
    work.catch(started.reject);
    active.id = (await started.promise).id;
    active.done = work
      .then(() => undefined)
      .finally(() => {
        active.finished = true;
      });
    active.done.catch(() => {});
    this.#active = active;
    return active;
  }
}
