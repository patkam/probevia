import type { ElementKind, Locator, Step } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import type {
  Driver,
  DriverSession,
  LocatorTrial,
  NamedElement,
  SessionOptions,
  WatchedSession,
} from "./driver.js";
import type { ExpandedStep, FlowCall } from "./expand.js";
import { writeLocators } from "./literal-text.js";
import { type PickedForStep, toPickedForStep } from "./picked-element.js";
import type { PreparedPart, PreparedTest } from "./prepare.js";
import type { StepField } from "./test-loader.js";

export interface StepPlace {
  phase: StepField;
  index: number;
}

export interface StepChange extends StepPlace {
  step: Step;
}

export interface NextStep extends StepPlace {
  step: Step;
  calls: readonly FlowCall[];
  isFirst: boolean;
  error?: string;
}

export type DebugStatus =
  "opening" | "running" | "paused" | "picking" | "done" | "closed";

export interface DebugState {
  status: DebugStatus;
  next?: NextStep;
  passed: readonly StepPlace[];
}

export type ResumeUntil = "nextStep" | "breakpoint";

export interface DebugEvents {
  changed(state: DebugState): void;
  pointed(element: NamedElement | undefined): void;
  picked(element: PickedForStep | undefined): void;
}

export interface StepDebuggerOptions {
  project: ProjectContext;
  test: PreparedTest;
  labels: Readonly<Record<ElementKind, string>>;
  breakpoints?: readonly StepPlace[];
  inspect?: boolean;
  headed?: boolean;
  events: DebugEvents;
}

const keyOf = ({ phase, index }: StepPlace) => `${phase}:${index}`;

export class StepDebugger {
  readonly #options: StepDebuggerOptions;
  readonly #controller = new AbortController();
  readonly #passed: StepPlace[] = [];
  #breakpoints: ReadonlySet<string> = new Set();
  #changes: ReadonlyMap<string, ExpandedStep[]> = new Map();
  #until: ResumeUntil = "nextStep";
  #status: DebugStatus = "opening";
  #next: NextStep | undefined;
  #session: WatchedSession | undefined;
  #goOn: (() => void) | undefined;
  #picksNext: boolean;

  constructor(options: StepDebuggerOptions) {
    this.#options = options;
    this.setBreakpoints(options.breakpoints ?? []);
    this.#picksNext = options.inspect ?? false;
    if (this.#picksNext) this.#until = "breakpoint";
  }

  get signal(): AbortSignal {
    return this.#controller.signal;
  }

  get test(): PreparedTest {
    return this.#options.test;
  }

  get state(): DebugState {
    return {
      status: this.#status,
      ...(this.#next ? { next: this.#next } : {}),
      passed: [...this.#passed],
    };
  }

  setBreakpoints(places: readonly StepPlace[]): void {
    this.#breakpoints = new Set(places.map(keyOf));
  }

  async open(driver: Driver, options: SessionOptions): Promise<DriverSession> {
    const { labels, headed = true, events, project } = this.#options;
    if (!driver.watch) throw new Error("browser นี้ run ทีละ step ไม่ได้");
    this.#session = await driver.watch({
      ...options,
      headed,
      labels,
      events: {
        action: () => {},
        problem: () => {},
        pointed: (element) =>
          events.pointed(
            element && {
              ...element,
              name: project.secrets.mask(element.name),
            },
          ),
        picked: (element) =>
          void toPicked(element, project).then(async (picked) => {
            await this.#stopPicking();
            events.picked(picked);
          }),
        closed: () => this.stop(),
      },
    });
    this.#become("running");
    return this.#session;
  }

  changeOf(place: StepPlace): ExpandedStep[] | undefined {
    return this.#changes.get(keyOf(place));
  }

  async beforeStep(next: NextStep): Promise<void> {
    if (this.signal.aborted) return;
    this.#next = next;
    const stops =
      this.#until === "nextStep" ||
      next.error !== undefined ||
      (next.isFirst && this.#breakpoints.has(keyOf(next)));
    if (!stops) {
      this.#changed();
      return;
    }
    const waiting = this.#wait("paused");
    if (this.#picksNext) {
      this.#picksNext = false;
      await this.setPicking(true).catch(() => this.#stopPicking());
    }
    await waiting;
  }

  stepPassed({ phase, index }: StepPlace): void {
    this.#passed.push({ phase, index });
  }

  async allPassed(): Promise<void> {
    this.#next = undefined;
    if (!this.signal.aborted) await this.#wait("done");
  }

  async resume(
    until: ResumeUntil,
    changes: readonly StepChange[],
  ): Promise<void> {
    const revised = new Map(
      changes.map((change) => [
        keyOf(change),
        this.#partOf(change.phase)?.revise?.(change.step, change.index) ?? [],
      ]),
    );
    await this.#stopPicking();
    if (this.#status !== "paused") throw new Error("ไม่ได้หยุดรออยู่ที่ step ไหน");
    this.#changes = revised;
    this.#until = until;
    if (this.#next) {
      const { error: _error, ...next } = this.#next;
      this.#next = next;
    }
    this.#become("running");
    this.#goOn?.();
  }

  async setPicking(picking: boolean): Promise<void> {
    if (!picking) return this.#stopPicking();
    if (this.#status !== "paused") return;
    this.#become("picking");
    await this.#session?.setMode("pick");
  }

  async tryLocator(locator: Locator): Promise<LocatorTrial> {
    const isWaiting = ["paused", "picking", "done"].includes(this.#status);
    if (!this.#session || !isWaiting) {
      throw new Error("ลองได้ตอนที่หยุดรออยู่เท่านั้น");
    }
    const [resolved] = this.#options.test.revise?.({ hover: locator }, 0) ?? [];
    const step = resolved?.step;
    const { count, better } = await this.#session.tryLocator(
      step && "hover" in step ? step.hover : locator,
    );
    return { count, better: writeLocators(better, this.#options.project) };
  }

  stop(): void {
    this.#controller.abort();
    this.#goOn?.();
  }

  ended(): void {
    this.#next = undefined;
    this.#become("closed");
  }

  #partOf(phase: StepField): PreparedPart | undefined {
    const { test } = this.#options;
    return phase === "steps" ? test : test[phase].find(({ revise }) => revise);
  }

  async #wait(status: "paused" | "done"): Promise<void> {
    await new Promise<void>((resolve) => {
      this.#goOn = resolve;
      this.#become(status);
    });
    this.#goOn = undefined;
  }

  async #stopPicking(): Promise<void> {
    if (this.#status !== "picking") return;
    await this.#session?.setMode("off");
    this.#become("paused");
  }

  #become(status: DebugStatus): void {
    this.#status = status;
    this.#changed();
  }

  #changed(): void {
    this.#options.events.changed(this.state);
  }
}

async function toPicked(
  element: Parameters<typeof toPickedForStep>[0] | undefined,
  project: ProjectContext,
): Promise<PickedForStep | undefined> {
  if (!element) return undefined;
  return toPickedForStep(element, project).catch(() => undefined);
}
