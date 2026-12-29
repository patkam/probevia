import { isOnThisComputer } from "@probevia/schema";

export interface MockviaHealth {
  project: string;
  url: string;
}

export interface MockviaRoute {
  id: string;
  method: string;
  url: string | { regex: string };
  default?: string;
  override: string | null;
  responses: Record<
    string,
    { label?: { th?: string; en?: string }; status?: number }
  >;
  matchers?: { id: string; response?: string }[];
}

export interface MockviaPreset {
  name: string;
  overrides: Record<string, string>;
}

export interface MockviaRoutes {
  routes: MockviaRoute[];
  presets: MockviaPreset[];
  activePreset: { name: string } | null;
}

export interface MockviaLogEntry {
  id: number;
  method: string;
  url: string;
  session?: string;
  body: { text: string };
  outcome: string;
  mock?: string;
  matcher?: string;
  response?: string;
  status: number | null;
  durationMs?: number;
}

export interface MockviaCoverage {
  mocks: {
    mock: string;
    method: string;
    url: MockviaRoute["url"];
    wires: { matcher: string | null; response: string; count: number }[];
    overrides: { response: string; count: number }[];
  }[];
}

export interface MockviaDrift {
  mock: string;
  response: string;
  check: { result: string };
}

export interface MockviaSample {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface MockviaMatch {
  outcome: string;
  mock?: string;
  matcher?: string;
  response?: string;
  forwarded: boolean;
  tried: {
    id: string;
    mismatches: { part: string; name?: string; message: string }[];
  }[];
}

export interface MockviaClientOptions {
  token?: string | undefined;
  tokenName?: string | undefined;
  session?: string | undefined;
}

export const defaultMockviaUrl = "http://127.0.0.1:4100";

const localAnswerWithinMs = 2000;
const remoteAnswerWithinMs = 10_000;
export class MockviaClient {
  readonly url: string;
  readonly session: string | undefined;
  readonly isLocal: boolean;
  readonly #token: string | undefined;
  readonly #tokenName: string;

  constructor(
    url: string = defaultMockviaUrl,
    { token, tokenName = "MOCKVIA_TOKEN", session }: MockviaClientOptions = {},
  ) {
    this.url = url.replace(/\/+$/, "");
    this.isLocal = isOnThisComputer(this.url);
    this.session = session;
    this.#token = token;
    this.#tokenName = tokenName;
  }

  withSession(session: string | undefined): MockviaClient {
    return new MockviaClient(this.url, {
      token: this.#token,
      tokenName: this.#tokenName,
      session,
    });
  }

  async health(): Promise<MockviaHealth> {
    const health = await this.#ask<Partial<MockviaHealth>>("GET", "health");
    if (typeof health.url !== "string") throw this.#notMockvia();
    return { project: health.project ?? "", url: health.url };
  }

  async hasSessions(): Promise<boolean> {
    const { status, text } = await this.#send("GET", "sessions");
    if (status === 404) return false;
    this.#read(status, text);
    return true;
  }

  async endSession(): Promise<void> {
    if (this.session === undefined) return;
    await this.#ask("DELETE", `sessions/${encodeURIComponent(this.session)}`);
  }

  routes(): Promise<MockviaRoutes> {
    return this.#askSession("GET", "routes");
  }

  setOverride(route: string, response: string): Promise<unknown> {
    const path = `routes/${encodeURIComponent(route)}/override`;
    return this.#askSession("PUT", path, { body: { response } });
  }

  applyPreset(name: string): Promise<unknown> {
    return this.#askSession("PUT", "preset", { body: { name } });
  }

  reset(): Promise<unknown> {
    return this.#askSession("POST", "reset");
  }

  resetState(): Promise<unknown> {
    return this.#askSession("POST", "state/reset", { body: {} });
  }

  log(after: number): Promise<{ entries: MockviaLogEntry[]; lastId: number }> {
    return this.#askSession("GET", "log", { query: { after: String(after) } });
  }

  match(request: MockviaSample): Promise<MockviaMatch> {
    return this.#askSession("POST", "match", { body: request });
  }

  startCoverage(): Promise<unknown> {
    return this.#askSession("POST", "coverage/start");
  }

  coverage(): Promise<MockviaCoverage> {
    return this.#askSession("GET", "coverage");
  }

  drift(): Promise<{ drifts: MockviaDrift[] }> {
    return this.#ask("GET", "drift");
  }

  #askSession<Answer>(
    method: string,
    path: string,
    {
      body,
      query = {},
    }: { body?: object; query?: Record<string, string> } = {},
  ): Promise<Answer> {
    const search = new URLSearchParams({
      ...query,
      ...(this.session === undefined ? {} : { session: this.session }),
    });
    const target = search.size > 0 ? `${path}?${search}` : path;
    return this.#ask(method, target, body);
  }

  async #ask<Answer>(
    method: string,
    path: string,
    body?: object,
  ): Promise<Answer> {
    const { status, text } = await this.#send(method, path, body);
    return this.#read(status, text) as Answer;
  }

  #read(status: number, text: string): unknown {
    const ok = status >= 200 && status < 300;
    if (ok && text === "") return undefined;
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      throw this.#notMockvia();
    }
    if (ok) return answer;
    const message = (answer as { error?: { message?: unknown } } | null)?.error
      ?.message;
    if (typeof message !== "string") throw this.#notMockvia();
    throw new Error(`Mockvia ตอบ HTTP ${status}: ${message}`);
  }

  async #send(method: string, path: string, body?: object) {
    let reply: { status: number; text: string };
    try {
      const response = await fetch(`${this.url}/__mockvia/${path}`, {
        method,
        signal: AbortSignal.timeout(
          this.isLocal ? localAnswerWithinMs : remoteAnswerWithinMs,
        ),
        headers: {
          ...(this.#token === undefined
            ? {}
            : { Authorization: `Bearer ${this.#token}` }),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      reply = { status: response.status, text: await response.text() };
    } catch {
      throw this.#unreachable();
    }
    if (reply.status === 401) throw this.#refused();
    return reply;
  }

  #refused(): Error {
    return new Error(
      this.#token === undefined
        ? `Mockvia ที่ ${this.url} ต้องใช้ token ให้ใส่ในหน้าตั้งค่าของแอป Probevia หรือตั้ง ${this.#tokenName} ใน .env แล้วใส่ mockvia.token: \${env.${this.#tokenName}} ใน probevia.config.yaml`
        : `token ของ Mockvia ที่ ${this.url} ไม่ถูกต้อง ให้ขอ token ล่าสุดจากคนที่ดูแล server แล้วใส่ใหม่`,
    );
  }

  #unreachable(): Error {
    return new Error(
      this.isLocal
        ? `ต่อ Mockvia ที่ ${this.url} ไม่ได้ ให้เปิด project ใน Mockvia แล้วกดเริ่ม mock server หรือสั่ง mockvia serve ถ้าใช้ port อื่นให้แก้ mockvia.url ใน probevia.config.yaml`
        : `ต่อ Mockvia ที่ ${this.url} ไม่ได้ ให้ตรวจว่า mockvia.url ถูกต้อง เครื่องนี้เข้า network ของ server ได้ และ server เปิดอยู่`,
    );
  }

  #notMockvia(): Error {
    return new Error(
      `${this.url} ไม่ใช่ control API ของ Mockvia ให้ตรวจ mockvia.url ใน probevia.config.yaml`,
    );
  }
}
