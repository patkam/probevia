import { setTimeout as sleep } from "node:timers/promises";
import type {
  AppliedMock,
  MockedRequest,
  MockUse,
  Step,
  StepOf,
} from "@probevia/schema";
import type { ResolvedMockvia } from "./config.js";
import type {
  InterceptedReply,
  InterceptedRequest,
  RequestInterceptor,
} from "./driver.js";
import {
  containsBody,
  containsQuery,
  readBody,
  type SentBody,
  showBody,
} from "./mock-body.js";
import { type ForwardedReply, forwardRequest, pathOf } from "./mock-forward.js";
import { compilePatterns } from "./mock-patterns.js";
import { mockProblem } from "./mock-references.js";
import type { MockviaClient, MockviaLogEntry } from "./mockvia-client.js";

type Expected = StepOf<"expectMock">["expectMock"];
type Matched = Pick<MockedRequest, "mock" | "by" | "matcher" | "response">;
type SeenRequest = MockedRequest & { sent: SentBody };

export interface TestMocksOptions {
  client: MockviaClient;
  serverUrl: string;
  settings: ResolvedMockvia;
  resetState: boolean;
  stale: ReadonlySet<string>;
  applying?(): void;
  resetDone?(): void;
  endSession?(): Promise<void>;
}

export interface ExpectMockContext {
  signal: AbortSignal;
  timeoutMs: number;
}

const matchHeader = "x-mockvia-match";
const unauthorized = "unauthorized";
const cannotConnect = new Set([
  "EAI_AGAIN",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "ETIMEDOUT",
]);
const intervalMs = 100;
const listedRequests = 20;
const outcomes: Record<string, MockedRequest["by"]> = {
  matcher: "matcher",
  default: "default",
  override: "override",
  proxy: "proxy",
};

export const staleKey = (mock: string, response: string) =>
  JSON.stringify([mock, response]);

function without<Value extends object>(value: Value): Value {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Value;
}

function readMatch(header: string): Matched | undefined {
  if (header === "cors-preflight") return undefined;
  if (header === "none" || header === "proxy") return { by: header };
  const [mock = "", how = "", response = ""] = header.split("; ");
  const [by = "", matcher] = how.split("=");
  return without({
    mock,
    by: outcomes[by] ?? "none",
    matcher,
    response: response.split("=")[1],
  });
}

function matchedBy(entry: MockviaLogEntry): Matched {
  const { mock, outcome, matcher, response } = entry;
  return without({ mock, by: outcomes[outcome] ?? "none", matcher, response });
}

function describeRequest(request: SeenRequest): string {
  const { method, url, by, matcher, response, sent } = request;
  const path = URL.canParse(url) ? pathOf(url) : url;
  const way = matcher === undefined ? by : `matcher ${matcher}`;
  const body = sent.text === "" ? "" : ` body ${showBody(sent)}`;
  return `- ${method} ${path} → ${response ?? "-"} (${way})${body}`;
}

function describeConditions(expected: Expected): string {
  const { response, matcher, body, query } = expected;
  return [
    ...(response === undefined ? [] : [`response "${response}"`]),
    ...(matcher === undefined ? [] : [`matcher "${matcher}"`]),
    ...(query === undefined ? [] : [`query ${JSON.stringify(query)}`]),
    ...(body === undefined
      ? []
      : [`body ${showBody({ text: "", value: body })}`]),
  ].join(" ");
}

function satisfies(
  { url, response, matcher, sent }: SeenRequest,
  expected: Expected,
): boolean {
  return (
    (expected.response ?? response) === response &&
    (expected.matcher ?? matcher) === matcher &&
    (expected.query === undefined || containsQuery(url, expected.query)) &&
    (expected.body === undefined || containsBody(sent.value, expected.body))
  );
}

function explain(
  expected: Expected,
  seen: readonly SeenRequest[],
  found: number,
  timeoutMs: number,
): string {
  const { route, times } = expected;
  const conditions = describeConditions(expected);
  const problem =
    times === undefined
      ? conditions === ""
        ? `ไม่มี request ถึง mock "${route}" (รอ ${timeoutMs} ms)`
        : `ไม่มี request ถึง mock "${route}" ที่มี ${conditions} (รอ ${timeoutMs} ms)`
      : `คาดว่ามี request ที่ตรงถึง mock "${route}" ${times} ครั้ง แต่มี ${found} ครั้ง`;
  if (seen.length === 0) return `${problem}\nmock นี้ยังไม่ได้รับ request`;
  return [
    problem,
    "request ที่ mock นี้ได้รับ",
    ...seen.slice(-listedRequests).map(describeRequest),
  ].join("\n");
}

export class TestMocks implements RequestInterceptor {
  readonly #options: TestMocksOptions;
  readonly #ended = new AbortController();
  readonly #requests: SeenRequest[] = [];
  readonly #pending = new Set<InterceptedRequest>();
  readonly #claimed = new Set<number>();
  readonly #applied: AppliedMock[] = [];
  readonly matches: (url: string) => boolean;
  #logStart = 0;
  #problem: string | undefined;

  constructor(options: TestMocksOptions) {
    this.#options = options;
    this.matches = compilePatterns(options.settings.intercept);
  }

  get problem(): string | undefined {
    return this.#problem;
  }

  async start(): Promise<void> {
    const { client, resetState } = this.#options;
    if (resetState) await client.resetState();
    const { lastId } = await client.log(Number.MAX_SAFE_INTEGER);
    this.#logStart = lastId;
  }

  async handle(request: InterceptedRequest): Promise<InterceptedReply> {
    this.#pending.add(request);
    try {
      return await this.#answer(request);
    } catch (error) {
      if (!this.#ended.signal.aborted) {
        this.#problem ??= error instanceof Error ? error.message : "";
      }
      return { action: "abort" };
    } finally {
      this.#pending.delete(request);
    }
  }

  async run(step: Step, context: ExpectMockContext): Promise<void> {
    const { client, applying } = this.#options;
    const problem = mockProblem(step, await client.routes());
    if (problem !== undefined) throw new Error(problem);
    if ("expectMock" in step) return this.#expect(step.expectMock, context);
    if (!("mock" in step)) return;
    applying?.();
    this.#applied.push(step.mock);
    if ("preset" in step.mock) await client.applyPreset(step.mock.preset);
    else await client.setOverride(step.mock.route, step.mock.response);
  }

  async finish(): Promise<MockUse> {
    const pending = [...this.#pending];
    this.#pending.clear();
    this.#ended.abort();
    try {
      for (const request of pending) {
        const found = await this.#findInLog(request);
        if (found && found.outcome !== "no-mock") {
          this.#add(request, matchedBy(found), {});
        }
      }
      const requests = await this.#allRequests();
      return {
        applied: this.#applied,
        requests: requests.map(({ sent: _sent, ...request }) => request),
      };
    } finally {
      await this.#cleanUp();
    }
  }

  async #cleanUp(): Promise<void> {
    const { client, resetDone, endSession } = this.#options;
    if (endSession) {
      await endSession();
    } else if (this.#applied.length > 0) {
      await client.reset();
      resetDone?.();
    }
  }

  async #answer(request: InterceptedRequest): Promise<InterceptedReply> {
    const { client, serverUrl, settings } = this.#options;
    const started = performance.now();
    let reply: ForwardedReply | undefined;
    try {
      reply = await forwardRequest(serverUrl, request, {
        signal: this.#ended.signal,
        session: client.session,
      });
    } catch (error) {
      this.#ended.signal.throwIfAborted();
      if (cannotConnect.has((error as NodeJS.ErrnoException).code ?? "")) {
        throw new Error(
          client.isLocal
            ? `mock server ของ Mockvia ที่ ${serverUrl} หยุดระหว่าง test ให้กดเริ่มใหม่ใน Mockvia`
            : `ต่อ mock server ของ Mockvia ที่ ${serverUrl} ไม่ได้ ให้คนที่ดูแล server ตรวจว่าเปิด port นี้ และ --public-url ถูกต้อง`,
        );
      }
    }
    const header = reply?.headers.find(([name]) => name === matchHeader)?.[1];
    if (header === unauthorized) {
      throw new Error(
        `mock server ของ Mockvia ที่ ${serverUrl} ต้องใช้ token ของ mock ซึ่ง Probevia ยังส่งให้ไม่ได้ ให้คนที่ดูแล server เอา --mock-token ออก`,
      );
    }
    if (header === "cors-preflight" && reply) {
      return { action: "reply", ...reply };
    }
    const matched =
      header === undefined
        ? await this.#matchFromLog(request)
        : (readMatch(header) as Matched);
    const durationMs = performance.now() - started;
    if (matched.by === "none" && settings.strict) {
      this.#add(request, matched, { durationMs });
      this.#problem ??=
        matched.mock === undefined
          ? `ไม่มี mock ของ ${request.method} ${request.url} ใน Mockvia และตั้ง mockvia.strict ไว้`
          : `mock "${matched.mock}" ไม่มี matcher ที่ตรงกับ ${request.method} ${request.url} และตั้ง mockvia.strict ไว้`;
      return { action: "abort" };
    }
    if (matched.mock === undefined && matched.by === "none") {
      this.#add(request, matched, {});
      return { action: "continue" };
    }
    this.#add(request, matched, {
      durationMs,
      ...(reply ? { status: reply.status } : {}),
    });
    return reply ? { action: "reply", ...reply } : { action: "abort" };
  }

  #add(
    { method, url, headers, body }: InterceptedRequest,
    matched: Matched,
    result: Pick<MockedRequest, "status" | "durationMs">,
  ): void {
    const text = body ? Buffer.from(body).toString("utf8") : "";
    this.#requests.push({
      method,
      url,
      ...matched,
      ...result,
      ...this.#staleness(matched),
      sent: readBody(text, headers["content-type"]),
    });
  }

  #staleness({ mock, response }: Matched): Pick<MockedRequest, "stale"> {
    return mock !== undefined &&
      response !== undefined &&
      this.#options.stale.has(staleKey(mock, response))
      ? { stale: true }
      : {};
  }

  async #matchFromLog(request: InterceptedRequest): Promise<Matched> {
    const entry = await this.#findInLog(request);
    if (entry) return matchedBy(entry);
    throw new Error(
      "ไม่รู้ว่า request นี้ตรงกับ mock ไหน เพราะ log ของ Mockvia ถูกล้าง ให้เปิด matchHeader ใน mockvia.yaml",
    );
  }

  async #findInLog({
    method,
    url,
  }: InterceptedRequest): Promise<MockviaLogEntry | undefined> {
    const path = pathOf(url);
    const { session } = this.#options.client;
    const entry = (await this.#readLog()).findLast(
      (item) =>
        item.session === session &&
        item.method === method &&
        item.url === path &&
        !this.#claimed.has(item.id),
    );
    if (entry) this.#claimed.add(entry.id);
    return entry;
  }

  async #readLog(): Promise<MockviaLogEntry[]> {
    const { client } = this.#options;
    const reader = client.isLocal ? client.withSession(undefined) : client;
    const { entries } = await reader.log(this.#logStart);
    return entries.filter(
      ({ session }) => session === undefined || session === client.session,
    );
  }

  async #allRequests(route?: string): Promise<SeenRequest[]> {
    const own = this.#requests.filter(
      ({ mock }) => route === undefined || mock === route,
    );
    if (route !== undefined && own.length > 0) return own;
    const intercepted = new Set(this.#requests.map(({ mock }) => mock));
    const others = (await this.#readLog()).flatMap((entry): SeenRequest[] => {
      const { mock, method, url, body, status, durationMs } = entry;
      if (mock === undefined || intercepted.has(mock)) return [];
      if (route !== undefined && mock !== route) return [];
      const matched = matchedBy(entry);
      return [
        {
          method,
          url,
          ...matched,
          ...(status === null ? {} : { status }),
          ...(durationMs === undefined ? {} : { durationMs }),
          ...this.#staleness(matched),
          sent: readBody(body.text, "application/x-www-form-urlencoded"),
        },
      ];
    });
    return [...own, ...others];
  }

  async #expect(
    expected: Expected,
    { signal, timeoutMs }: ExpectMockContext,
  ): Promise<void> {
    const { route, times } = expected;
    for (;;) {
      const seen = await this.#allRequests(route);
      const found = seen.filter((request) => satisfies(request, expected));
      const enough =
        times === undefined ? found.length > 0 : found.length === times;
      if (enough) return;
      if (signal.aborted || found.length > (times ?? found.length)) {
        throw new Error(explain(expected, seen, found.length, timeoutMs));
      }
      await sleep(intervalMs, undefined, { signal }).catch(() => {});
    }
  }
}
