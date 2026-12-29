import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import {
  type Driver,
  displayPath,
  type EnvironmentVariables,
  flowSuffix,
  loadProject,
  looksSecret,
  type MockviaTokens,
  type RecordingEvents,
  RecordingSession,
  targetFor,
  thumbnailsFolder,
  writeNewFlow,
  writeNewTest,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import {
  EngineError,
  type EngineEvent,
  type LocatorTrial,
  type ParamsOf,
} from "@probevia/protocol";
import type { ElementKind, Locator, Step } from "@probevia/schema";
import { callerOfFlow, readYamlTest } from "./editor.js";

interface Current {
  path: string;
  target?: string;
  session: RecordingSession;
}

export class Recorder {
  readonly #driver: Driver;
  readonly #processEnv: EnvironmentVariables;
  readonly #send: (event: EngineEvent) => void;
  readonly #mockviaTokens: MockviaTokens;
  #opening: Promise<Current | undefined> = Promise.resolve(undefined);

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

  async start(params: ParamsOf<"record.start">): Promise<void> {
    const previous = this.#opening;
    const opening = previous.then(async (current) => {
      await current?.session.close();
      return this.#open(params);
    });
    this.#opening = opening.catch(() => undefined);
    await opening;
  }

  async setStatus({ status }: ParamsOf<"record.status">): Promise<void> {
    await (await this.#current()).session.setStatus(status);
  }

  async add(step: Step): Promise<void> {
    (await this.#current()).session.add(step);
  }

  async remove(index: number): Promise<void> {
    (await this.#current()).session.remove(index);
  }

  async tryLocator(locator: Locator): Promise<LocatorTrial> {
    return (await this.#current()).session.tryLocator(locator);
  }

  async save({
    name,
    as = "test",
  }: ParamsOf<"record.save">): Promise<{ file: string }> {
    const { path, target, session } = await this.#current();
    await session.close();
    const steps = [...session.state.steps];
    const file =
      as === "flow"
        ? await writeNewFlow(path, { name, steps })
        : await writeNewTest(path, {
            name,
            ...(target === undefined ? {} : { target }),
            steps,
          });
    this.#opening = Promise.resolve(undefined);
    return { file: displayPath(file, path) };
  }

  async close(): Promise<{ steps: Step[] }> {
    const current = await this.#opening;
    this.#opening = Promise.resolve(undefined);
    await current?.session.close();
    return { steps: [...(current?.session.state.steps ?? [])] };
  }

  async #current(): Promise<Current> {
    const current = await this.#opening;
    if (current) return current;
    throw new EngineError("invalidRequest", "nothing is being recorded");
  }

  async #open(params: ParamsOf<"record.start">): Promise<Current> {
    const { path, environment, file, url, replay, record } = params;
    const readOwn = file?.endsWith(flowSuffix) ? callerOfFlow : readYamlTest;
    const test = file === undefined ? undefined : await readOwn(path, file);
    const variables = { ...params.variables, ...test?.variables };
    const project = await loadProject({
      cwd: path,
      processEnv: this.#processEnv,
      mockviaTokens: this.#mockviaTokens,
      defaultBrowser: this.#driver.defaultBrowser?.(),
      ...(environment === undefined ? {} : { envName: environment }),
    });
    for (const [name, value] of Object.entries(variables)) {
      if (looksSecret(name)) project.secrets.add(name, String(value));
    }
    const { targets } = project.config;
    const target =
      params.target ??
      test?.target ??
      (url !== undefined && URL.canParse(url)
        ? targetFor(url, targets)
        : undefined);
    const session = await RecordingSession.open({
      project,
      driver: this.#driver,
      record,
      labels: params.labels as Record<ElementKind, string>,
      events: this.#events(path),
      ...(url === undefined ? {} : { url }),
      ...(target === undefined ? {} : { target }),
      variables,
      ...(replay === undefined ? {} : { replay }),
    });
    return { path, session, ...(target === undefined ? {} : { target }) };
  }

  #events(path: string): RecordingEvents {
    return {
      changed: ({ replayStopped, ...state }) =>
        this.#send({
          type: "recordingChanged",
          recording: {
            ...state,
            path,
            ...(replayStopped
              ? {
                  replayStopped: {
                    step: replayStopped.step,
                    ...(replayStopped.message === undefined
                      ? {}
                      : { message: toEngineMessage(replayStopped.message) }),
                  },
                }
              : {}),
          },
        }),
      pointed: (element) =>
        this.#send({ type: "elementPointed", element: element ?? null }),
      picked: (element) =>
        this.#send({ type: "elementPicked", element: element ?? null }),
    };
  }
}

export async function readThumbnail(
  path: string,
  file: string,
): Promise<{ image: string | null }> {
  const folder = join(path, thumbnailsFolder);
  const place = resolve(path, file);
  const name = relative(folder, place);
  if (!/^[\w-]+\.png$/.test(name)) return { image: null };
  const image = await readFile(place).catch(() => undefined);
  return {
    image: image ? `data:image/png;base64,${image.toString("base64")}` : null,
  };
}
