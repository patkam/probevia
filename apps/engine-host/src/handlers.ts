import {
  addDataRow,
  copyEnvironment,
  type Driver,
  defaultSettings,
  deleteFlow,
  deleteTest,
  displayPath,
  duplicateTest,
  type EnvironmentVariables,
  exportTests,
  importTests,
  listDataFiles,
  markReviewed,
  moveTest,
  openData,
  planExport,
  planImport,
  removeDataRow,
  renameTest,
  saveFlow,
  saveSecret,
  saveSecretVariable,
  saveSteps,
  setDataCell,
  setKeepSession,
  setTestData,
  setTestTags,
  stringifyStep,
  writeNewFlow,
} from "@probevia/core";
import {
  EngineError,
  type EngineEvent,
  type MethodHandlers,
} from "@probevia/protocol";
import type { Browser } from "@probevia/schema";
import { BrowserDownloads, type DownloadBrowser } from "./browsers.js";
import { toTestData } from "./data.js";
import { DebugService } from "./debug.js";
import { listFlows, openFlow, openTest } from "./editor.js";
import { toProblem } from "./failures.js";
import type { FileShare } from "./file-share.js";
import { latestMcpLog } from "./mcp.js";
import { readMockvia } from "./mockvia.js";
import { TokenStore } from "./mockvia-tokens.js";
import {
  importRows,
  readPools,
  readRows,
  releaseRows,
  setWarnAt,
} from "./pools.js";
import { ProjectWatcher } from "./project-watcher.js";
import {
  changeSettings,
  changeUrl,
  create,
  listRuns,
  listTests,
  readOverview,
  readSettings,
  summarize,
} from "./projects.js";
import { createQueue } from "./queue.js";
import { Recorder, readThumbnail } from "./recorder.js";
import {
  openRun,
  readHistory,
  removeRuns,
  saveHar,
  saveMedia,
  saveReport,
} from "./run-results.js";
import { RunService } from "./runs.js";

export interface EngineOptions {
  version: string;
  driver: Driver;
  processEnv: EnvironmentVariables;
  isBrowserInstalled(browser: Browser): boolean;
  downloadBrowser: DownloadBrowser;
  cli: readonly string[];
}

export function createHandlers(
  options: EngineOptions,
  send: (event: EngineEvent) => void,
  files: FileShare,
): MethodHandlers {
  const { processEnv, driver, version, cli } = options;
  const tokens = new TokenStore();
  const runs = new RunService(driver, processEnv, send, tokens.find);
  const recorder = new Recorder(driver, processEnv, send, tokens.find);
  const debug = new DebugService(driver, processEnv, send, tokens.find);
  const watcher = new ProjectWatcher((path) =>
    send({ type: "projectChanged", path }),
  );
  const downloads = new BrowserDownloads(options, send);
  const inTurn = createQueue();
  const defaultBrowser = () =>
    driver.defaultBrowser?.() ?? defaultSettings.browser;
  const settingsOf = (path: string) =>
    readSettings(path, processEnv, defaultBrowser(), cli);
  return {
    "engine.info": async () => ({ version }),
    "project.summary": ({ path }) =>
      inTurn(() => summarize(path, defaultBrowser())),
    "project.settings": ({ path }) => inTurn(() => settingsOf(path)),
    "mcp.latestLog": async ({ path }) => ({
      file: await latestMcpLog(path, processEnv),
    }),
    "mockvia.status": (params) => readMockvia(params, processEnv, tokens.find),
    "mockvia.useToken": async ({ url, token }) => {
      tokens.use(url, token);
      return null;
    },
    "project.update": ({ path, changes }) =>
      inTurn(async () => {
        await changeSettings(path, changes);
        return settingsOf(path);
      }),
    "project.changeUrl": ({ path, url }) =>
      inTurn(async () => {
        await changeUrl(path, url);
        return settingsOf(path);
      }),
    "secret.save": async ({ path, ...secret }) => {
      await inTurn(() => saveSecret(path, secret, processEnv));
      return null;
    },
    "variable.saveSecret": async ({ path, ...variable }) => {
      await inTurn(() => saveSecretVariable(path, variable, processEnv));
      return null;
    },
    "environment.copy": async ({ path, from, to }) => {
      await inTurn(() => copyEnvironment(path, from, to));
      return null;
    },
    "project.create": (params) => create(params, defaultBrowser()),
    "project.watch": async ({ path }) => {
      watcher.watch(path);
      return null;
    },
    "project.runs": listRuns,
    "project.overview": (params) => inTurn(() => readOverview(params)),
    "tests.list": ({ path }) => inTurn(() => listTests(path, defaultBrowser())),
    "tests.rename": async ({ path, file, name }) => {
      await inTurn(() => renameTest(path, file, name));
      return null;
    },
    "tests.duplicate": async ({ path, file, name }) => ({
      file: displayPath(
        await inTurn(() => duplicateTest(path, file, name)),
        path,
      ),
    }),
    "tests.delete": async ({ path, file }) => {
      await inTurn(() => deleteTest(path, file));
      return null;
    },
    "tests.setTags": async ({ path, file, tags }) => {
      await inTurn(() => setTestTags(path, file, tags));
      return null;
    },
    "tests.exportPlan": ({ path, files }) =>
      inTurn(() => planExport(path, files)),
    "tests.export": async ({ path, files, to }) => {
      await inTurn(() => exportTests(path, files, to));
      return null;
    },
    "tests.importPlan": ({ path, from }) =>
      inTurn(async () => {
        const plan = await planImport(path, from, processEnv);
        return { ...plan, problems: plan.problems.map(toProblem) };
      }),
    "tests.import": async ({ path, from, version, choices }) => ({
      files: await inTurn(() => importTests(path, from, version, choices)),
    }),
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
    "test.setData": async ({ path, file, data }) => {
      await inTurn(() => setTestData(path, file, data ?? undefined));
      return null;
    },
    "data.files": async ({ path }) => ({ files: await listDataFiles(path) }),
    "data.open": async ({ path, data }) =>
      toTestData(await inTurn(() => openData(path, data)), path),
    "data.setCell": async ({ path, data, version, ...change }) =>
      toTestData(
        await inTurn(() => setDataCell(path, data, version, change)),
        path,
      ),
    "data.addRow": async ({ path, data, version, values }) =>
      toTestData(
        await inTurn(() => addDataRow(path, data, version, values)),
        path,
      ),
    "data.removeRow": async ({ path, data, version, row }) =>
      toTestData(
        await inTurn(() => removeDataRow(path, data, version, row)),
        path,
      ),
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
    "run.start": (params) =>
      inTurn(async () => {
        await debug.makeWay();
        return runs.start(params);
      }),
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
    "debug.start": (params) =>
      inTurn(async () => {
        if (runs.isBusy) throw new EngineError("busy", "a run is in progress");
        await debug.start(params);
        return null;
      }),
    "debug.resume": async ({ until, changes }) => {
      await debug.current.resume(until, changes);
      return null;
    },
    "debug.breakpoints": async ({ breakpoints }) => {
      debug.current.setBreakpoints(breakpoints);
      return null;
    },
    "debug.pick": async ({ picking }) => {
      await debug.current.setPicking(picking);
      return null;
    },
    "debug.tryLocator": ({ locator }) => debug.current.tryLocator(locator),
    "debug.stop": async () => {
      await debug.stop();
      return null;
    },
    "thumbnail.read": ({ path, file }) => readThumbnail(path, file),
    "run.results": (params) => openRun(params, files),
    "run.saveHar": saveHar,
    "run.export": (params) => saveReport(params, send),
    "runs.delete": (params) => inTurn(() => removeRuns(params)),
    "media.export": (params) => saveMedia(params, send),
    "test.history": readHistory,
    "pool.list": (params) => inTurn(() => readPools(params)),
    "pool.rows": (params) => inTurn(() => readRows(params)),
    "pool.import": (params) => inTurn(() => importRows(params)),
    "pool.release": (params) => inTurn(() => releaseRows(params)),
    "pool.setWarnAt": (params) => inTurn(() => setWarnAt(params)),
    "browser.status": async ({ browser }) => ({
      installed: options.isBrowserInstalled(browser),
    }),
    "browser.install": async ({ browser }) => {
      downloads.start(browser);
      return null;
    },
    "browser.cancel": async ({ browser }) => {
      downloads.cancel(browser);
      return null;
    },
    "browser.list": async () => downloads.list(),
  };
}
