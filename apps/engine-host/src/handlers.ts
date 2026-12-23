import {
  type Driver,
  deleteFlow,
  displayPath,
  type EnvironmentVariables,
  markReviewed,
  moveTest,
  saveFlow,
  saveSteps,
  setKeepSession,
  setTestTags,
  stringifyStep,
  writeNewFlow,
} from "@probevia/core";
import type { EngineEvent, MethodHandlers } from "@probevia/protocol";
import type { Browser } from "@probevia/schema";
import { listFlows, openFlow, openTest } from "./editor.js";
import type { FileShare } from "./file-share.js";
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
import { openRun, readHistory, saveHar } from "./run-results.js";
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
  files: FileShare,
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
    "test.open": ({ path, file }) => inTurn(() => openTest(path, file)),
    "test.save": ({ path, file, version, steps, earlier }) =>
      inTurn(() => saveSteps(path, file, version, steps, earlier)),
    "test.markReviewed": async ({ path, file }) => {
      await inTurn(() => markReviewed(path, file));
      return null;
    },
    "step.yaml": async ({ step }) => ({ text: stringifyStep(step) }),
    "flows.list": ({ path }) => inTurn(() => listFlows(path)),
    "flow.open": ({ path, file }) => inTurn(() => openFlow(path, file)),
    "flow.create": async ({ path, ...flow }) => ({
      file: displayPath(await inTurn(() => writeNewFlow(path, flow)), path),
    }),
    "flow.save": ({ path, file, version, earlier, ...edited }) =>
      inTurn(() => saveFlow(path, file, version, edited, earlier)),
    "flow.keepSession": async ({ path, file, version, keep }) => {
      await inTurn(() => setKeepSession(path, file, version, keep));
      return null;
    },
    "flow.delete": async ({ path, file }) => {
      await inTurn(() => deleteFlow(path, file));
      return null;
    },
    "run.start": (params) => inTurn(() => runs.start(params)),
    "run.stop": async ({ runId }) => {
      runs.stop(runId);
      return null;
    },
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
    "record.save": (params) => inTurn(() => recorder.save(params)),
    "record.close": () => recorder.close(),
    "thumbnail.read": ({ path, file }) => readThumbnail(path, file),
    "run.results": (params) => openRun(params, files),
    "run.saveHar": saveHar,
    "test.history": readHistory,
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
