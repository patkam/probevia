import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  isOnThisComputer,
  type MockCoverage,
  type MockviaReport,
  type TestReport,
} from "@probevia/schema";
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
  hasSessions: boolean;
  counted: MockviaCoverage;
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
  'const { PROBEVIA_MOCKVIA_TOKEN: token } = process.env; fetch(process.argv[1] + "/__mockvia/reset", { method: "POST", headers: token ? { Authorization: "Bearer " + token } : {} }).catch(() => {})';

function resetNow({ url, token = "" }: ResolvedMockvia): void {
  const place = url.replace(/\/+$/, "");
  spawnSync(process.execPath, ["-e", resetScript, place], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PROBEVIA_MOCKVIA_TOKEN: token,
    },
    timeout: resetWithinMs,
    stdio: "ignore",
    windowsHide: true,
  });
}

export const newMockviaSession = () => `probevia-${randomUUID()}`;

export function mockviaClientFor(
  settings: ResolvedMockvia,
  session: string,
): MockviaClient {
  const client = new MockviaClient(settings.url, settings);
  return client.isLocal ? client : client.withSession(session);
}

export async function checkMockvia(
  client: MockviaClient,
): Promise<Pick<Connection, "health" | "hasSessions">> {
  const health = await client.health();
  const hasSessions = await client.hasSessions();
  if (client.isLocal) return { health, hasSessions };
  if (!hasSessions) {
    throw new Error(
      `Mockvia ที่ ${client.url} เป็นรุ่นเก่าที่ไม่มี session ให้คนที่ดูแล server อัปเดต Mockvia ก่อน เพื่อไม่ให้ test ของแต่ละคนทับกัน`,
    );
  }
  if (isOnThisComputer(health.url)) {
    throw new Error(
      `Mockvia ที่ ${client.url} บอกว่า mock server อยู่ที่ ${health.url} ซึ่งเครื่องอื่นเข้าไม่ได้ ให้คนที่ดูแล server ตั้ง --public-url`,
    );
  }
  return { health, hasSessions };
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

function addCounts(
  { mocks }: MockviaCoverage,
  added: MockviaCoverage,
): MockviaCoverage {
  return {
    mocks: mocks.map((counted) => {
      const more = added.mocks.find(({ mock }) => mock === counted.mock);
      if (!more) return counted;
      const overrides = counted.overrides.map((item) => ({ ...item }));
      for (const { response, count } of more.overrides) {
        const known = overrides.find((item) => item.response === response);
        if (known) known.count += count;
        else overrides.push({ response, count });
      }
      return {
        ...counted,
        wires: counted.wires.map((wire) => ({
          ...wire,
          count:
            wire.count +
            (more.wires.find(
              ({ matcher, response }) =>
                matcher === wire.matcher && response === wire.response,
            )?.count ?? 0),
        })),
        overrides,
      };
    }),
  };
}

function warnAboutOverrides(
  { routes, activePreset }: MockviaRoutes,
  ownSessions: boolean,
  warn: (message: string) => void,
): void {
  const forced = routes.flatMap(({ id, override }) =>
    override === null ? [] : [`${id} → ${override}`],
  );
  if (ownSessions && (activePreset || forced.length > 0)) {
    warn(
      `Mockvia มี response ที่ตั้งค้างไว้ก่อน run คือ ${activePreset ? `preset ${activePreset.name}` : forced.join(", ")} แต่ test ไม่ได้ response นี้ เพราะแต่ละ test ใช้ session ของตัวเอง ถ้าต้องการ ให้ใส่ step mock ใน test`,
    );
  } else if (activePreset) {
    warn(
      `Mockvia ใช้ preset "${activePreset.name}" อยู่ก่อน run test จะได้ response ตาม preset นี้`,
    );
  } else if (forced.length > 0) {
    warn(
      `Mockvia มี response ที่ตั้งค้างไว้ก่อน run คือ ${forced.join(", ")} test จะได้ response ตามนี้`,
    );
  }
}

export async function openLiveMocks(
  { mockvia }: ResolvedConfig,
  sharedSession?: string,
): Promise<TestMocks | undefined> {
  if (!mockvia) return undefined;
  const client = mockviaClientFor(
    mockvia,
    sharedSession ?? newMockviaSession(),
  );
  const { health } = await checkMockvia(client);
  const endsSession =
    client.session !== undefined && sharedSession === undefined;
  const mocks = new TestMocks({
    client,
    serverUrl: health.url,
    settings: mockvia,
    resetState: false,
    stale: new Set(),
    ...(endsSession
      ? { endSession: () => client.endSession().catch(() => {}) }
      : {}),
  });
  await mocks.start();
  return mocks;
}

export class MockviaRun {
  readonly #client: MockviaClient;
  readonly #runClient: MockviaClient;
  readonly #settings: ResolvedMockvia;
  readonly #options: MockviaRunOptions;
  readonly #partial: boolean;
  readonly #keepsApart: boolean;
  readonly #forces: boolean;
  #connection: Connection | undefined;
  #problem = "";

  private constructor(
    settings: ResolvedMockvia,
    { tests, partial = false }: PreparedRun,
    options: MockviaRunOptions,
  ) {
    this.#client = new MockviaClient(settings.url, settings);
    this.#runClient = this.#client.withSession(newMockviaSession());
    this.#settings = settings;
    this.#partial = partial;
    this.#options = options;
    const using = tests.filter((test) => test.mockvia);
    this.#keepsApart =
      !this.#client.isLocal || using.every((test) => this.#canBeAlone(test));
    this.#forces = using.some((test) =>
      [...test.beforeEach, test, ...test.afterEach].some(({ steps }) =>
        steps.some((step) => "mock" in step),
      ),
    );
  }

  static async open(
    prepared: PreparedRun,
    options: MockviaRunOptions,
  ): Promise<MockviaRun | undefined> {
    const { mockvia } = prepared.project.config;
    if (!mockvia || !prepared.tests.some((test) => test.mockvia)) {
      return undefined;
    }
    const run = new MockviaRun(mockvia, prepared, options);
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
    const { health, stale, hasSessions } = this.#connection;
    const options = {
      serverUrl: health.url,
      settings: this.#settings,
      stale,
    };
    if (hasSessions && this.#canBeAlone(test)) {
      const client = this.#client.withSession(newMockviaSession());
      return new TestMocks({
        ...options,
        client,
        resetState: false,
        endSession: () => this.#endSession(client),
      });
    }
    if (!this.#client.isLocal) {
      const client = this.#runClient;
      return new TestMocks({ ...options, client, resetState: false });
    }
    let forget = () => {};
    return new TestMocks({
      ...options,
      client: this.#client,
      resetState: test.mockvia.resetState,
      applying: () => {
        forget();
        forget = onExit(() => resetNow(this.#settings));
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
    if (!this.#connection) return undefined;
    const { health, known, counted, hasSessions } = this.#connection;
    const own = hasSessions && this.#keepsApart;
    const coverage = this.#options.coverage
      ? await this.#readCoverage(own ? this.#runClient : this.#client)
      : undefined;
    if (!this.#client.isLocal)
      await this.#runClient.endSession().catch(() => {});
    return (
      coverage && {
        project: health.project,
        coverage: toCoverage(
          own ? addCounts(coverage, counted) : coverage,
          known,
          this.#partial || stopped,
        ),
      }
    );
  }

  #canBeAlone({ mockvia }: PreparedTest): boolean {
    const isAsked =
      !this.#client.isLocal || this.#settings.intercept.length > 0;
    return mockvia?.resetState === true && isAsked;
  }

  async #readCoverage(
    client: MockviaClient,
  ): Promise<MockviaCoverage | undefined> {
    try {
      return await client.coverage();
    } catch (error) {
      const reason = (error as Error).message;
      this.#options.warn(`อ่าน coverage ของ mock ไม่ได้: ${reason}`);
      return undefined;
    }
  }

  async #endSession(client: MockviaClient): Promise<void> {
    const connection = this.#connection as Connection;
    if (this.#options.coverage && this.#keepsApart) {
      const used = await this.#readCoverage(client);
      if (used) {
        connection.counted = connection.counted.mocks.length
          ? addCounts(connection.counted, used)
          : used;
      }
    }
    await client.endSession().catch(() => {});
  }

  async #connect(): Promise<void> {
    const { coverage, warn } = this.#options;
    try {
      const { health, hasSessions } = await checkMockvia(this.#client);
      const known = await this.#client.routes();
      const stale = await staleResponses(this.#client);
      const own = hasSessions && this.#keepsApart;
      if (coverage && !own) await this.#client.startCoverage();
      if (this.#client.isLocal) warnAboutOverrides(known, own, warn);
      if (!hasSessions && this.#forces) {
        warn(
          "Mockvia รุ่นนี้ไม่มี session จึงยัง run ได้ทีละชุด ถ้ามี run อื่นใช้ Mockvia ตัวนี้พร้อมกัน step mock จะเปลี่ยน response ของกันและกัน",
        );
      }
      this.#connection = {
        health,
        hasSessions,
        known,
        stale,
        counted: { mocks: [] },
      };
    } catch (error) {
      this.#problem = (error as Error).message;
    }
  }
}

function joined(problems: readonly BlockedTest[]): string {
  return [...new Set(problems.map(({ message }) => message))].join("\n");
}
