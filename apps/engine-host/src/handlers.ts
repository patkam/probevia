import {
  type Driver,
  displayPath,
  type EnvironmentVariables,
  moveTest,
  setTestTags,
} from "@probevia/core";
import type { EngineEvent, MethodHandlers } from "@probevia/protocol";
import type { Browser } from "@probevia/schema";
import { ProjectWatcher } from "./project-watcher.js";
import {
  changeSettings,
  changeUrl,
  create,
  listRuns,
  listTests,
  readSettings,
  summarize,
} from "./projects.js";
import { createQueue } from "./queue.js";
import { Recorder, readThumbnail } from "./recorder.js";
import { RunService } from "./runs.js";

export interface EngineOptions {
  version: string;
  driver: Driver;
  processEnv: EnvironmentVariables;
  isBrowserInstalled(browser: Browser): boolean;
  installBrowsers(browsers: readonly Browser[]): Promise<number>;
}

export function createHandlers(
  options: EngineOptions,
  send: (event: EngineEvent) => void,
): MethodHandlers {
  const { processEnv, driver, version } = options;
  const runs = new RunService(driver, processEnv, send);
  const recorder = new Recorder(driver, processEnv, send);
  const watcher = new ProjectWatcher((path) =>
    send({ type: "projectChanged", path }),
  );
  const installing = new Set<Browser>();
  const inTurn = createQueue();
  const install = async (browser: Browser) => {
    const code = await options.installBrowsers([browser]).catch(() => 1);
    installing.delete(browser);
    send({ type: "browserInstalled", browser, ok: code === 0 });
  };
  return {
    "engine.info": async () => ({ version }),
    "project.summary": ({ path }) => inTurn(() => summarize(path)),
    "project.settings": ({ path }) =>
      inTurn(() => readSettings(path, processEnv)),
    "project.update": ({ path, changes }) =>
      inTurn(async () => {
        await changeSettings(path, changes);
        return readSettings(path, processEnv);
      }),
    "project.changeUrl": ({ path, url }) =>
      inTurn(async () => {
        await changeUrl(path, url);
        return readSettings(path, processEnv);
      }),
    "project.create": create,
    "project.watch": async ({ path }) => {
      watcher.watch(path);
      return null;
    },
    "project.runs": ({ path, limit }) => listRuns(path, limit),
    "tests.list": ({ path }) => inTurn(() => listTests(path)),
    "tests.setTags": async ({ path, file, tags }) => {
      await inTurn(() => setTestTags(path, file, tags));
      return null;
    },
    "tests.move": async ({ path, file, suite }) => ({
      file: displayPath(await moveTest(path, file, suite), path),
    }),
    "run.start": (params) => inTurn(() => runs.start(params)),
    "record.start": async (params) => {
      await recorder.start(params);
      return null;
    },
    "record.status": async (params) => {
      await recorder.setStatus(params);
      return null;
    },
    "record.add": async ({ step }) => {
      await recorder.add(step);
      return null;
    },
    "record.remove": async ({ index }) => {
      await recorder.remove(index);
      return null;
    },
    "record.tryLocator": ({ locator }) => recorder.tryLocator(locator),
    "record.save": ({ name }) => inTurn(() => recorder.save(name)),
    "record.close": async () => {
      await recorder.close();
      return null;
    },
    "thumbnail.read": ({ path, file }) => readThumbnail(path, file),
    "browser.status": async ({ browser }) => ({
      installed: options.isBrowserInstalled(browser),
    }),
    "browser.install": async ({ browser }) => {
      if (!installing.has(browser)) {
        installing.add(browser);
        void install(browser);
      }
      return null;
    },
  };
}
