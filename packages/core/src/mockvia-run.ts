import { spawnSync } from "node:child_process";
import type { MockCoverage, MockviaReport, TestReport } from "@probevia/schema";
import { onExit } from "signal-exit";
import type { ResolvedConfig, ResolvedMockvia } from "./config.js";
import type { StepOrigin } from "./expand.js";
import { mockProblem } from "./mock-references.js";
import {
  MockviaClient,
  type MockviaCoverage,
  type MockviaHealth,
  type MockviaRoute,
  type MockviaRoutes,
} from "./mockvia-client.js";
import type { PreparedRun, PreparedTest } from "./prepare.js";
import { staleKey, TestMocks } from "./test-mocks.js";

interface Connection {
  health: MockviaHealth;
  known: MockviaRoutes;
  stale: ReadonlySet<string>;
}

export interface MockviaRunOptions {
  coverage: boolean;
  warn(message: string): void;
}

export interface BlockedTest {
  message: string;
  at?: StepOrigin;
}

const resetWithinMs = 3000;
const resetScript =
  'fetch(process.argv[1] + "/__mockvia/reset", { method: "POST" }).catch(() => {})';

function resetNow(url: string): void {
  spawnSync(process.execPath, ["-e", resetScript, url], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    timeout: resetWithinMs,
    stdio: "ignore",
    windowsHide: true,
  });
}

async function staleResponses(client: MockviaClient): Promise<Set<string>> {
  const { drifts } = await client.drift().catch(() => ({ drifts: [] }));
  return new Set(
    drifts
      .filter(({ check }) => check.result === "changed")
      .map(({ mock, response }) => staleKey(mock, response)),
  );
}

function shownUrl(url: MockviaRoute["url"]): string {
  return typeof url === "string" ? url : url.regex;
}

function toCoverage(
  { mocks }: MockviaCoverage,
  { routes }: MockviaRoutes,
  partial: boolean,
): MockCoverage {
  const statusOf = (mock: string, response: string) => {
    const route = routes.find(({ id }) => id === mock);
    const found = route?.responses[response];
    return found ? { status: found.status ?? 200 } : {};
  };
  const wires = mocks.flatMap((mock) => mock.wires);
  return {
    ...(partial ? { partial: true } : {}),
    used: wires.filter(({ count }) => count > 0).length,
    total: wires.length,
    mocks: mocks.map(({ mock, method, url, wires, overrides }) => ({
      mock,
      method,
      url: shownUrl(url),
      wires: wires.map(({ matcher, response, count }) => ({
        ...(matcher === null ? {} : { matcher }),
        response,
        ...statusOf(mock, response),
        count,
      })),
      overrides: overrides.map(({ response, count }) => ({
        response,
        ...statusOf(mock, response),
        count,
      })),
    })),
  };
}

function warnAboutOverrides(
  { routes, activePreset }: MockviaRoutes,
  warn: (message: string) => void,
): void {
  const forced = routes.flatMap(({ id, override }) =>
    override === null ? [] : [`${id} → ${override}`],
  );
  if (activePreset) {
    warn(
      `Mockvia ใช้ preset "${activePreset.name}" อยู่ก่อน run test จะได้ response ตาม preset นี้`,
    );
  } else if (forced.length > 0) {
    warn(
      `Mockvia มี response ที่ตั้งค้างไว้ก่อน run คือ ${forced.join(", ")} test จะได้ response ตามนี้`,
    );
  }
}

export async function openLiveMocks({
  mockvia,
}: ResolvedConfig): Promise<TestMocks | undefined> {
  if (!mockvia) return undefined;
  const client = new MockviaClient(mockvia.url);
  const { url: serverUrl } = await client.health();
  const mocks = new TestMocks({
    client,
    serverUrl,
    settings: mockvia,
    resetState: false,
    stale: new Set(),
  });
  await mocks.start();
  return mocks;
}

export class MockviaRun {
  readonly #client: MockviaClient;
  readonly #settings: ResolvedMockvia;
  readonly #options: MockviaRunOptions;
  readonly #partial: boolean;
  #connection: Connection | undefined;
  #problem = "";

  private constructor(
    settings: ResolvedMockvia,
    partial: boolean,
    options: MockviaRunOptions,
  ) {
    this.#client = new MockviaClient(settings.url);
    this.#settings = settings;
    this.#partial = partial;
    this.#options = options;
  }

  static async open(
    { project, tests, partial = false }: PreparedRun,
    options: MockviaRunOptions,
  ): Promise<MockviaRun | undefined> {
    const { mockvia } = project.config;
    if (!mockvia || !tests.some((test) => test.mockvia)) return undefined;
    const run = new MockviaRun(mockvia, partial, options);
    await run.#connect();
    return run;
  }

  problemWith(test: PreparedTest): BlockedTest | undefined {
    if (!test.mockvia) return undefined;
    if (!this.#connection) return { message: this.#problem };
    const { known } = this.#connection;
    const problems: BlockedTest[] = [];
    for (const part of [...test.beforeEach, test, ...test.afterEach]) {
      for (const [index, step] of part.steps.entries()) {
        if (part.completions.has(index)) continue;
        const message = mockProblem(step, known);
        const at = part.positions[index];
        if (message !== undefined && at) problems.push({ message, at });
      }
    }
    const [first] = problems;
    return first && { ...first, message: joined(problems) };
  }

  mocksOf(test: PreparedTest): TestMocks | undefined {
    if (!test.mockvia || !this.#connection) return undefined;
    const { health, stale } = this.#connection;
    let forget = () => {};
    return new TestMocks({
      client: this.#client,
      serverUrl: health.url,
      settings: this.#settings,
      resetState: test.mockvia.resetState,
      stale,
      applying: () => {
        forget();
        forget = onExit(() => resetNow(this.#client.url));
      },
      resetDone: () => forget(),
    });
  }

  warnAboutStale(
    name: string,
    { requests }: NonNullable<TestReport["mockvia"]>,
  ) {
    const stale = requests.filter((request) => request.stale);
    if (stale.length === 0) return;
    const listed = new Set(
      stale.map(({ mock, response }) => `${mock}/${response}`),
    );
    this.#options.warn(
      `test "${name}" ผ่านโดยใช้ response ที่ไม่ตรงกับ API จริงแล้ว ตามผลตรวจล่าสุดของ Mockvia: ${[...listed].join(", ")}`,
    );
  }

  async report(stopped: boolean): Promise<MockviaReport | undefined> {
    if (!this.#connection || !this.#options.coverage) return undefined;
    const { health, known } = this.#connection;
    try {
      const coverage = await this.#client.coverage();
      return {
        project: health.project,
        coverage: toCoverage(coverage, known, this.#partial || stopped),
      };
    } catch (error) {
      const reason = (error as Error).message;
      this.#options.warn(`อ่าน coverage ของ mock ไม่ได้: ${reason}`);
      return undefined;
    }
  }

  async #connect(): Promise<void> {
    try {
      const health = await this.#client.health();
      const known = await this.#client.routes();
      const stale = await staleResponses(this.#client);
      if (this.#options.coverage) await this.#client.startCoverage();
      warnAboutOverrides(known, this.#options.warn);
      this.#connection = { health, known, stale };
    } catch (error) {
      this.#problem = (error as Error).message;
    }
  }
}

function joined(problems: readonly BlockedTest[]): string {
  return [...new Set(problems.map(({ message }) => message))].join("\n");
}
