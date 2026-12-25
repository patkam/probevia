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

export const defaultMockviaUrl = "http://127.0.0.1:4100";

const answerWithinMs = 2000;

export class MockviaClient {
  readonly url: string;
  readonly #signal: AbortSignal | undefined;

  constructor(url: string = defaultMockviaUrl, signal?: AbortSignal) {
    this.url = url.replace(/\/+$/, "");
    this.#signal = signal;
  }

  async health(): Promise<MockviaHealth> {
    const health = await this.#ask<Partial<MockviaHealth>>("GET", "health");
    if (typeof health.url !== "string") throw this.#notMockvia();
    return { project: health.project ?? "", url: health.url };
  }

  routes(): Promise<MockviaRoutes> {
    return this.#ask("GET", "routes");
  }

  setOverride(route: string, response: string): Promise<unknown> {
    const path = `routes/${encodeURIComponent(route)}/override`;
    return this.#ask("PUT", path, { response });
  }

  applyPreset(name: string): Promise<unknown> {
    return this.#ask("PUT", "preset", { name });
  }

  reset(): Promise<unknown> {
    return this.#ask("POST", "reset");
  }

  resetState(): Promise<unknown> {
    return this.#ask("POST", "state/reset", {});
  }

  log(after: number): Promise<{ entries: MockviaLogEntry[]; lastId: number }> {
    return this.#ask("GET", `log?after=${after}`);
  }

  match(request: MockviaSample): Promise<MockviaMatch> {
    return this.#ask("POST", "match", request);
  }

  startCoverage(): Promise<unknown> {
    return this.#ask("POST", "coverage/start");
  }

  coverage(): Promise<MockviaCoverage> {
    return this.#ask("GET", "coverage");
  }

  drift(): Promise<{ drifts: MockviaDrift[] }> {
    return this.#ask("GET", "drift");
  }

  async #ask<Answer>(
    method: string,
    path: string,
    body?: object,
  ): Promise<Answer> {
    const { ok, status, text } = await this.#send(method, path, body);
    if (ok && text === "") return undefined as Answer;
    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      throw this.#notMockvia();
    }
    if (ok) return answer as Answer;
    const message = (answer as { error?: { message?: unknown } } | null)?.error
      ?.message;
    if (typeof message !== "string") throw this.#notMockvia();
    throw new Error(`Mockvia ตอบ HTTP ${status}: ${message}`);
  }

  async #send(method: string, path: string, body: object | undefined) {
    const limits = [
      AbortSignal.timeout(answerWithinMs),
      ...(this.#signal ? [this.#signal] : []),
    ];
    try {
      const reply = await fetch(`${this.url}/__mockvia/${path}`, {
        method,
        signal: AbortSignal.any(limits),
        ...(body && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      return { ok: reply.ok, status: reply.status, text: await reply.text() };
    } catch {
      throw new Error(
        `ต่อ Mockvia ที่ ${this.url} ไม่ได้ ให้เปิด project ใน Mockvia แล้วกดเริ่ม mock server หรือสั่ง mockvia serve ถ้าใช้ port อื่นให้แก้ mockvia.url ใน probevia.config.yaml`,
      );
    }
  }

  #notMockvia(): Error {
    return new Error(
      `${this.url} ไม่ใช่ control API ของ Mockvia ให้ตรวจ mockvia.url ใน probevia.config.yaml`,
    );
  }
}
