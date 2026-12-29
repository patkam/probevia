import { EventEmitter } from "node:events";
import {
  type Driver,
  displayPath,
  type EnvironmentVariables,
  type HookName,
  type MockviaTokens,
  type PreparedRun,
  type PreparedTest,
  prepareRun,
  type RunEvents,
  type RunFolder,
  run,
  type SecretRegistry,
  type StepResult,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import {
  EngineError,
  type EngineEvent,
  type FinishedStep,
  type ParamsOf,
  type PlannedStep,
  type StepPhase,
} from "@probevia/protocol";
import { writeReports } from "@probevia/reporter";

type Send = (event: EngineEvent) => void;

export function masked<Value>(value: Value, secrets: SecretRegistry): Value {
  const visit = (item: unknown): unknown => {
    if (typeof item === "string") return secrets.mask(item);
    if (Array.isArray(item)) return item.map(visit);
    if (item === null || typeof item !== "object") return item;
    return Object.fromEntries(
      Object.entries(item).map(([key, inner]) => [key, visit(inner)]),
    );
  };
  return visit(value) as Value;
}

function plannedSteps(test: PreparedTest): PlannedStep[] {
  const { beforeEach, afterEach } = test;
  const parts: [StepPhase, readonly { steps: PlannedStep["step"][] }[]][] = [
    ["beforeEach", beforeEach],
    ["steps", [test]],
    ["afterEach", afterEach],
  ];
  return parts.flatMap(([phase, list]) =>
    list.flatMap(({ steps }) => steps.map((step) => ({ phase, step }))),
  );
}

const phaseOf = (phase: HookName | undefined): StepPhase => phase ?? "steps";

function toFinishedStep(
  { step, phase, status, durationMs, reusedSession, error }: StepResult,
  secrets: SecretRegistry,
): FinishedStep {
  return {
    phase: phaseOf(phase),
    step: masked(step, secrets),
    status,
    durationMs,
    reusedSession: reusedSession ?? false,
    ...(error === undefined
      ? {}
      : { error: toEngineMessage(secrets.mask(error)) }),
  };
}

export class RunService {
  readonly #driver: Driver;
  readonly #processEnv: EnvironmentVariables;
  readonly #send: Send;
  readonly #mockviaTokens: MockviaTokens;
  #busy = false;
  #current: { runId: string; controller: AbortController } | undefined;

  constructor(
    driver: Driver,
    processEnv: EnvironmentVariables,
    send: Send,
    mockviaTokens: MockviaTokens,
  ) {
    this.#driver = driver;
    this.#processEnv = processEnv;
    this.#send = send;
    this.#mockviaTokens = mockviaTokens;
  }

  get isBusy(): boolean {
    return this.#busy;
  }

  async start(params: ParamsOf<"run.start">): Promise<{ runId: string }> {
    if (this.#busy) throw new EngineError("busy", "a run is in progress");
    this.#busy = true;
    try {
      const prepared = await prepareRun({
        cwd: params.path,
        processEnv: this.#processEnv,
        mockviaTokens: this.#mockviaTokens,
        defaultBrowser: this.#driver.defaultBrowser?.(),
        ...(params.files ? { paths: params.files } : {}),
        ...(params.environment ? { envName: params.environment } : {}),
      });
      if (prepared.tests.length === 0) {
        throw new EngineError("noTests", "no test to run");
      }
      return { runId: await this.#launch(prepared, params) };
    } catch (error) {
      this.#busy = false;
      throw error;
    }
  }

  stop(runId: string): void {
    if (this.#current?.runId === runId) this.#current.controller.abort();
  }

  async #launch(
    prepared: PreparedRun,
    { path, language }: ParamsOf<"run.start">,
  ): Promise<string> {
    const { secrets, config } = prepared.project;
    const events: RunEvents = new EventEmitter();
    const controller = new AbortController();
    const started = Promise.withResolvers<RunFolder>();
    let runId = "";
    let test = -1;
    events.once("runStart", (folder) => {
      runId = folder.id;
      this.#current = { runId, controller };
      this.#send({
        type: "runStarted",
        runId,
        path,
        ...(config.envName === undefined
          ? {}
          : { environment: config.envName }),
        tests: prepared.tests.map((item) => ({
          file: displayPath(item.file, path),
          name: secrets.mask(item.name),
          browser: item.browser,
          ...(item.row
            ? {
                row: {
                  number: item.row.number,
                  label: secrets.mask(item.row.label),
                },
              }
            : {}),
          steps: masked(plannedSteps(item), secrets),
        })),
      });
      started.resolve(folder);
    });
    events.on("testStart", () => {
      test += 1;
      this.#send({ type: "testStarted", runId, test });
    });
    events.on("testRetry", (_failed, attempt) => {
      this.#send({ type: "testRestarted", runId, test, attempt });
    });
    events.on("sessionExpired", () => {
      this.#send({ type: "testRestarted", runId, test, attempt: 1 });
    });
    events.on("stepEnd", (step) => {
      const result = toFinishedStep(step, secrets);
      this.#send({ type: "stepFinished", runId, test, result });
    });
    events.on("preview", (picture) => {
      const png = Buffer.from(picture).toString("base64");
      this.#send({ type: "runPreview", runId, test, png });
    });
    events.on("testEnd", ({ status, durationMs, flaky, stopped, error }) => {
      this.#send({
        type: "testFinished",
        runId,
        test,
        status,
        durationMs,
        flaky: flaky ?? false,
        stopped: stopped ?? false,
        ...(error === undefined
          ? {}
          : { error: toEngineMessage(secrets.mask(error)) }),
      });
    });
    const warn = (message: string) => {
      const text = secrets.mask(message);
      this.#send({ type: "runWarning", runId, message: toEngineMessage(text) });
    };
    events.on("warning", warn);
    const work = run(prepared, this.#driver, {
      events,
      source: "app",
      signal: controller.signal,
    }).then(async (result) => {
      const { html } = await writeReports(prepared, result, {
        cwd: config.root,
        language,
        warn,
      });
      this.#busy = false;
      this.#send({
        type: "runFinished",
        runId,
        status: result.status,
        stopped: result.stopped ?? false,
        durationMs: result.durationMs,
        reportFile: html,
      });
    });
    work.catch((error: Error) => {
      this.#busy = false;
      const message = toEngineMessage(secrets.mask(error.message));
      if (runId !== "") this.#send({ type: "runBroken", runId, message });
      started.reject(error);
    });
    return (await started.promise).id;
  }
}
