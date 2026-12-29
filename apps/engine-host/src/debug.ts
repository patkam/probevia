import {
  type DebugState,
  type Driver,
  debugTest,
  displayPath,
  type EnvironmentVariables,
  type MockviaTokens,
  type PreparedRun,
  type PreparedTest,
  prepareRun,
  StepDebugger,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import {
  type Debugging,
  EngineError,
  type EngineEvent,
  type ParamsOf,
} from "@probevia/protocol";
import type { ElementKind } from "@probevia/schema";
import { masked } from "./runs.js";

interface Current {
  debug: StepDebugger;
  ended: Promise<void>;
}

export class DebugService {
  readonly #driver: Driver;
  readonly #processEnv: EnvironmentVariables;
  readonly #send: (event: EngineEvent) => void;
  readonly #mockviaTokens: MockviaTokens;
  #current: Current | undefined;

  constructor(
    driver: Driver,
    processEnv: EnvironmentVariables,
    send: (event: EngineEvent) => void,
    mockviaTokens: MockviaTokens,
  ) {
    this.#driver = driver;
    this.#processEnv = processEnv;
    this.#send = send;
    this.#mockviaTokens = mockviaTokens;
  }

  get current(): StepDebugger {
    if (this.#current) return this.#current.debug;
    throw new EngineError("invalidRequest", "no test is run step by step");
  }

  async start(params: ParamsOf<"debug.start">): Promise<void> {
    const { path, file, environment, row, breakpoints, inspect } = params;
    await this.makeWay();
    const prepared = await prepareRun({
      cwd: path,
      paths: [file],
      processEnv: this.#processEnv,
      mockviaTokens: this.#mockviaTokens,
      defaultBrowser: this.#driver.defaultBrowser?.(),
      ...(environment === undefined ? {} : { envName: environment }),
    });
    const [first] = prepared.tests;
    const test =
      prepared.tests.find((item) => item.row?.number === row) ?? first;
    if (!test) throw new EngineError("noTests", "no test to run");
    if (test.script) {
      throw new EngineError("invalidRequest", "only for tests made of steps");
    }
    const send = this.#sender(path, prepared, test);
    const debug = new StepDebugger({
      project: prepared.project,
      test,
      labels: params.labels as Record<ElementKind, string>,
      breakpoints,
      ...(inspect === undefined ? {} : { inspect }),
      events: {
        changed: (state) => {
          if (state.status !== "closed") send(state);
        },
        pointed: (element) =>
          this.#send({ type: "debugPointed", element: element ?? null }),
        picked: (element) =>
          this.#send({ type: "debugPicked", element: element ?? null }),
      },
    });
    send(debug.state);
    const ended = debugTest(prepared, this.#driver, debug)
      .catch((error: Error) => ({ error: error.message }))
      .then(({ error }) => {
        this.#current = undefined;
        send(debug.state, error);
      });
    this.#current = { debug, ended };
  }

  async makeWay(): Promise<void> {
    if (this.#current && this.#current.debug.state.status !== "done") {
      throw new EngineError("busy", "a test is run step by step");
    }
    await this.stop();
  }

  async stop(): Promise<void> {
    const current = this.#current;
    current?.debug.stop();
    await current?.ended;
  }

  #sender(path: string, { project }: PreparedRun, test: PreparedTest) {
    const { secrets } = project;
    const { row, browser } = test;
    const file = displayPath(test.file, path);
    const about = {
      path,
      file,
      browser,
      ...(row
        ? { row: { number: row.number, label: secrets.mask(row.label) } }
        : {}),
    };
    return ({ status, next, passed }: DebugState, error?: string) => {
      const debug: Debugging = {
        ...about,
        status,
        passed,
        ...(next
          ? {
              next: {
                phase: next.phase,
                index: next.index,
                isFirst: next.isFirst,
                step: masked(next.step, secrets),
                flows: next.calls.map(({ name }) => secrets.mask(name)),
                ...(next.error === undefined
                  ? {}
                  : { error: toEngineMessage(next.error) }),
              },
            }
          : {}),
        ...(error === undefined
          ? {}
          : { error: toEngineMessage(secrets.mask(error)) }),
      };
      this.#send({ type: "debugChanged", debug });
    };
  }
}
