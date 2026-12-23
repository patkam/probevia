import { stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import {
  type Driver,
  discoverTests,
  displayPath,
  formatDiagnostic,
  type LoadedTest,
  listRunIds,
  loadTests,
  ProbeviaError,
  prepareRun,
  readResults,
} from "@probevia/core";
import {
  nonEmptyString,
  type Results,
  type StepReport,
  type TestReport,
} from "@probevia/schema";
import { z } from "zod";
import { type ActiveRun, RunTracker } from "./run-tracker.js";
import { defineTool, type Tool, type ToolCall, toJson } from "./tool.js";
import type { Workspace } from "./workspace.js";

const defaultWaitMs = 40_000;
const longestHistory = 50;

interface LastResult {
  status: TestReport["status"];
  runId: string;
  startedAt: string;
}

const keyOf = (file: string, name: string) => JSON.stringify([file, name]);

async function lastResults(
  resultsDir: string,
  wanted: ReadonlySet<string>,
): Promise<Map<string, LastResult>> {
  const found = new Map<string, LastResult>();
  const ids = await listRunIds(resultsDir);
  for (const runId of ids.slice(0, longestHistory)) {
    if ([...wanted].every((key) => found.has(key))) break;
    const results = await readResults(resultsDir, runId).catch(() => undefined);
    const inRun = new Map<string, LastResult>();
    for (const { file, name, status, startedAt } of results?.tests ?? []) {
      const key = keyOf(file, name);
      if (inRun.get(key)?.status !== "failed") {
        inRun.set(key, { status, runId, startedAt });
      }
    }
    for (const [key, result] of inRun) {
      if (!found.has(key)) found.set(key, result);
    }
  }
  return found;
}

async function loadEach(files: readonly string[], root: string) {
  const tests: LoadedTest[] = [];
  const problems: string[] = [];
  for (const file of files) {
    try {
      tests.push(...(await loadTests(file)));
    } catch (error) {
      if (!(error instanceof ProbeviaError)) throw error;
      problems.push(
        ...error.diagnostics.map((item) => formatDiagnostic(item, root)),
      );
    }
  }
  return { tests, problems };
}

function insideProject(path: string, root: string): string {
  const inside = relative(root, resolve(root, path));
  if (inside.startsWith("..") || isAbsolute(inside)) {
    throw new ProbeviaError({ message: `"${path}" อยู่นอก project` });
  }
  return inside === "" ? "." : inside;
}

export class TestTools {
  readonly #workspace: Workspace;
  readonly #tracker: RunTracker;

  constructor(workspace: Workspace, driver: Driver, waitMs = defaultWaitMs) {
    this.#workspace = workspace;
    this.#tracker = new RunTracker(workspace, driver, waitMs);
  }

  tools(): Tool[] {
    return [
      defineTool({
        name: "list_tests",
        description: "รายการ test ใน project พร้อมไฟล์ tag และผลล่าสุด",
        input: z.strictObject({
          filter: nonEmptyString
            .optional()
            .describe("แสดงเฉพาะ test ที่ชื่อ ไฟล์ หรือ tag มีคำนี้"),
        }),
        readOnly: true,
        run: ({ filter }) => this.#list(filter),
      }),
      defineTool({
        name: "run_tests",
        description:
          "run test ใน project แล้วคืนผลพร้อม runId ถ้านานกว่า 40 วินาทีจะคืน runId ก่อน ให้เรียก get_results ต่อจนจบ",
        input: z.strictObject({
          paths: z
            .array(nonEmptyString)
            .min(1)
            .optional()
            .describe("ไฟล์หรือโฟลเดอร์จากราก project ไม่ใส่คือทุก test"),
          tags: z
            .array(nonEmptyString)
            .min(1)
            .optional()
            .describe("เลือก test ที่มี tag ใด tag หนึ่ง"),
          env: nonEmptyString
            .optional()
            .describe("environment ใน probevia.config.yaml"),
        }),
        run: async ({ paths, tags, env }, call) => {
          const active = await this.#tracker.start(() =>
            this.#prepare(paths, tags, env),
          );
          return this.#report(active, call);
        },
      }),
      defineTool({
        name: "get_results",
        description:
          "ผลของการ run: test และ step ที่พัง error และ path ของภาพ video และ HAR ถ้ายัง run อยู่จะรอให้ไม่เกิน 40 วินาที",
        input: z.strictObject({
          runId: nonEmptyString.describe("runId จาก run_tests หรือ list_tests"),
        }),
        readOnly: true,
        run: async ({ runId }, call) => {
          const active = this.#tracker.find(runId);
          if (active) return this.#report(active, call);
          await this.#workspace.load();
          return this.#results(runId);
        },
      }),
    ];
  }

  close(): void {
    this.#tracker.close();
  }

  async #list(filter: string | undefined): Promise<string> {
    const { config } = await this.#workspace.load();
    const { root, settings } = config;
    const files = await discoverTests(root, root, undefined);
    const { tests, problems } = await loadEach(files, root);
    const wanted = filter?.toLowerCase() ?? "";
    const shown = tests
      .map(({ file, test }) => ({ file: displayPath(file, root), test }))
      .filter(({ file, test }) =>
        [test.name, file, ...(test.tags ?? [])].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
      );
    const last = await lastResults(
      settings.resultsDir,
      new Set(shown.map(({ file, test }) => keyOf(file, test.name))),
    );
    return toJson({
      tests: shown.map(({ file, test }) => ({
        name: test.name,
        file,
        tags: test.tags ?? [],
        ...(test.env ? { env: test.env } : {}),
        ...(test.needsReview ? { needsReview: true } : {}),
        lastResult: last.get(keyOf(file, test.name)) ?? null,
      })),
      ...(problems.length > 0 ? { problems } : {}),
    });
  }

  async #prepare(
    paths: string[] | undefined,
    tags: string[] | undefined,
    env: string | undefined,
  ) {
    const { config } = await this.#workspace.loadReviewed(env);
    const { root, envName } = config;
    const prepared = await prepareRun({
      cwd: root,
      processEnv: this.#workspace.processEnv,
      secrets: this.#workspace.secrets,
      ...(paths
        ? { paths: paths.map((path) => insideProject(path, root)) }
        : {}),
      ...(tags ? { tags } : {}),
      ...(envName === undefined ? {} : { envName }),
    });
    if (prepared.tests.length === 0) {
      throw new ProbeviaError({
        message:
          prepared.found === 0 ? "ไม่พบ test file" : "ไม่มี test ที่ตรงกับเงื่อนไข",
      });
    }
    return prepared;
  }

  async #report(active: ActiveRun, call: ToolCall): Promise<string> {
    if (!(await this.#tracker.wait(active, call))) {
      return toJson({
        runId: active.id,
        status: "running",
        progress: active.progress,
        next: `เรียก get_results ด้วย runId ${active.id} เพื่อรอผล`,
      });
    }
    await active.done;
    return this.#results(active.id);
  }

  async #results(runId: string): Promise<string> {
    const { resultsDir } = this.#workspace;
    const results = await readResults(resultsDir, runId);
    const folder = join(resultsDir, runId);
    const fileOf = async (path: string) => {
      const file = join(folder, path);
      const size = (await stat(file).catch(() => undefined))?.size;
      return { path: file, ...(size === undefined ? {} : { bytes: size }) };
    };
    return toJson(await summarize(results, fileOf, folder));
  }
}

type FileOf = (path: string) => Promise<{ path: string; bytes?: number }>;

function describeFailure(steps: readonly StepReport[], test: TestReport) {
  const index = steps.findIndex(({ status }) => status === "failed");
  const step = steps[index];
  if (!step) return {};
  return {
    failedStep: {
      number: index + 1,
      step: step.description,
      at: `${step.file ?? test.file}:${step.line}`,
      error: step.error,
    },
  };
}

async function summarize(
  { id, status, environment, startedAt, durationMs, tests }: Results,
  fileOf: FileOf,
  folder: string,
) {
  const passed = tests.filter((test) => test.status === "passed").length;
  return {
    runId: id,
    status,
    ...(environment === undefined ? {} : { environment }),
    startedAt,
    durationMs,
    passed,
    failed: tests.length - passed,
    report: join(folder, "report.html"),
    tests: await Promise.all(
      tests.map(async (test) => ({
        name: test.name,
        file: test.file,
        browser: test.browser,
        status: test.status,
        durationMs: test.durationMs,
        ...(test.flaky ? { flaky: true } : {}),
        ...(test.error === undefined ? {} : { error: test.error }),
        ...describeFailure(test.steps, test),
        ...(test.video ? { video: await fileOf(test.video.path) } : {}),
        ...(test.videoError === undefined
          ? {}
          : { videoError: test.videoError }),
        ...(test.network
          ? {
              har: await fileOf(test.network.har),
              failedRequests: test.network.failed,
            }
          : {}),
        screenshots: await Promise.all(
          test.steps
            .flatMap(({ screenshots }) => screenshots)
            .map(async ({ name, path }) => ({ name, ...(await fileOf(path)) })),
        ),
      })),
    ),
  };
}
