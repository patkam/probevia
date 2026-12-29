import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

type Json = Record<string, unknown>;

export interface FakeResponse {
  status?: number;
  body?: unknown;
  label?: { th?: string; en?: string };
  headers?: [string, string][];
  delayMs?: number;
}

export interface FakeRoute {
  id: string;
  method: string;
  url: string | { regex: string };
  default?: string;
  responses: Record<string, FakeResponse>;
  matchers?: { id: string; response: string; when: Json }[];
}

export interface FakeLogEntry {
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

export interface FakeMockviaOptions {
  routes?: FakeRoute[];
  presets?: { name: string; overrides: Record<string, string> }[];
  drifts?: { mock: string; response: string; check: { result: string } }[];
  matchHeader?: boolean;
  sessions?: boolean;
  token?: string;
}

interface FakeSession {
  overrides: Map<string, string>;
  counts: Map<string, number>;
  activePreset: string | null;
}

const newSession = (): FakeSession => ({
  overrides: new Map(),
  counts: new Map(),
  activePreset: null,
});

export const loginRoute: FakeRoute = {
  id: "post-login",
  method: "POST",
  url: "/login",
  default: "unauthorized-401",
  matchers: [
    {
      id: "right-password",
      response: "ok-200",
      when: { username: "demo", password: "1234" },
    },
  ],
  responses: {
    "ok-200": { status: 200, body: { token: "t" }, label: { en: "Signed in" } },
    "unauthorized-401": { status: 401, body: { message: "no" } },
    "error-500": { status: 500, body: { message: "down" } },
  },
};

export const cartRoute: FakeRoute = {
  id: "get-cart",
  method: "GET",
  url: "/carts/:id",
  default: "ok-200",
  responses: { "ok-200": { body: { items: [] } }, empty: { status: 204 } },
};

const bodyOf = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
};

function readJson(text: string): Json {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function matchesPath(url: FakeRoute["url"], path: string): boolean {
  if (typeof url !== "string") return new RegExp(url.regex).test(path);
  return new RegExp(`^${url.replace(/:\w+/g, "[^/]+")}$`).test(path);
}

export async function startMockvia({
  routes = [loginRoute, cartRoute],
  presets = [{ name: "down", overrides: { "post-login": "error-500" } }],
  drifts = [],
  matchHeader = true,
  sessions: hasSessions = false,
  token,
}: FakeMockviaOptions = {}) {
  const shared = newSession();
  const sessions = new Map<string, FakeSession>();
  const ended: string[] = [];
  const calls: string[] = [];
  const log: FakeLogEntry[] = [];
  let lastId = 0;

  const use = (name: string | undefined) => {
    if (name === undefined || !hasSessions) return shared;
    const session = sessions.get(name) ?? newSession();
    sessions.set(name, session);
    return session;
  };

  const choose = (
    { overrides }: FakeSession,
    method: string,
    path: string,
    body: Json,
  ) => {
    const route = routes.find(
      (item) => item.method === method && matchesPath(item.url, path),
    );
    if (!route) return { outcome: "no-mock" };
    const override = overrides.get(route.id);
    if (override !== undefined) {
      return { mock: route.id, outcome: "override", response: override };
    }
    const matcher = route.matchers?.find(({ when }) =>
      Object.entries(when).every(([name, value]) => body[name] === value),
    );
    if (matcher) {
      const { id, response } = matcher;
      return { mock: route.id, outcome: "matcher", matcher: id, response };
    }
    return route.default === undefined
      ? { mock: route.id, outcome: "no-matcher" }
      : { mock: route.id, outcome: "default", response: route.default };
  };

  const coverage = ({ counts }: FakeSession) =>
    routes.map(({ id, method, url, matchers = [], ...route }) => {
      const count = (way: string) => counts.get(`${id} ${way}`) ?? 0;
      return {
        mock: id,
        method,
        url,
        wires: [
          ...matchers.map((matcher) => ({
            matcher: matcher.id as string | null,
            response: matcher.response,
            count: count(`matcher ${matcher.id}`),
          })),
          ...(route.default === undefined
            ? []
            : [
                {
                  matcher: null,
                  response: route.default,
                  count: count("default undefined"),
                },
              ]),
        ],
        overrides: Object.keys(route.responses).flatMap((response) =>
          count(`override ${response}`) > 0
            ? [{ response, count: count(`override ${response}`) }]
            : [],
        ),
      };
    });

  const control = (
    method: string,
    path: string,
    search: string,
    sent: Json,
  ) => {
    const query = new URLSearchParams(search);
    const name = query.get("session") ?? undefined;
    const isReading = method === "GET";
    const session =
      isReading && name !== undefined && !sessions.has(name)
        ? newSession()
        : use(name);
    const { overrides, counts } = session;
    const [, gone] = /^sessions\/(.+)$/.exec(path) ?? [];
    if (method === "DELETE" && gone !== undefined) {
      sessions.delete(decodeURIComponent(gone));
      ended.push(decodeURIComponent(gone));
      return undefined;
    }
    const [, route] = /^routes\/(.+)\/override$/.exec(path) ?? [];
    if (route !== undefined) {
      overrides.set(decodeURIComponent(route), String(sent.response));
      return { ok: true };
    }
    switch (`${method} ${path}`) {
      case "GET health":
        return { app: "mockvia", project: "shop-demo", url: address };
      case "GET routes":
        return {
          routes: routes.map(({ matchers, ...item }) => ({
            ...item,
            ...(matchers ? { matchers } : {}),
            override: overrides.get(item.id) ?? null,
          })),
          presets,
          activePreset:
            session.activePreset === null
              ? null
              : { name: session.activePreset },
        };
      case "PUT preset": {
        const preset = presets.find(({ name }) => name === sent.name);
        session.activePreset = String(sent.name);
        for (const [id, response] of Object.entries(preset?.overrides ?? {})) {
          overrides.set(id, response);
        }
        return { ok: true };
      }
      case "POST reset":
        overrides.clear();
        session.activePreset = null;
        return undefined;
      case "POST state/reset":
        return { ok: true };
      case "GET log": {
        const after = Number(query.get("after"));
        const entries = log.filter(
          (entry) =>
            entry.id > after && (name === undefined || entry.session === name),
        );
        return { entries, lastId };
      }
      case "POST match": {
        const { pathname } = new URL(String(sent.url), "http://localhost");
        const body = readJson(String(sent.body ?? ""));
        const found = choose(session, String(sent.method), pathname, body);
        const { matchers = [] } =
          routes.find(({ id }) => id === found.mock) ?? {};
        return {
          ...found,
          forwarded: false,
          tried: matchers.map(({ id, when }) => ({
            id,
            mismatches: Object.entries(when)
              .filter(([name, value]) => body[name] !== value)
              .map(([name]) => ({ part: "body", name, message: "differs" })),
          })),
        };
      }
      case "POST coverage/start":
        counts.clear();
        return { ok: true };
      case "GET coverage":
        return { mocks: coverage(session) };
      case "GET sessions":
        return { sessions: [...sessions.keys()].map((id) => ({ name: id })) };
      case "GET drift":
        return { drifts };
      default:
        return undefined;
    }
  };

  const server = createServer(async (request, response) => {
    const { method = "GET", url = "/" } = request;
    const text = await bodyOf(request);
    const { pathname, search } = new URL(url, "http://localhost");
    if (pathname.startsWith("/__mockvia/")) {
      const path = pathname.slice("/__mockvia/".length);
      calls.push([method, path, text].filter(Boolean).join(" "));
      const given = request.headers.authorization;
      if (token !== undefined && given !== `Bearer ${token}`) {
        response.writeHead(401).end('{"error":{"message":"no token"}}');
        return;
      }
      if (path.startsWith("sessions") && !hasSessions) {
        response.writeHead(404).end('{"error":{"message":"no endpoint"}}');
        return;
      }
      const refusal = broken.get(path);
      if (refusal) {
        response.writeHead(refusal.status).end(refusal.text);
        return;
      }
      const answer = control(method, path, search, readJson(text));
      response.writeHead(200, { "content-type": "application/json" });
      response.end(answer === undefined ? "" : JSON.stringify(answer));
      return;
    }
    const allow = { "access-control-allow-origin": "*" };
    if (method === "OPTIONS") {
      response.writeHead(204, {
        ...allow,
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
        "x-mockvia-match": "cors-preflight",
      });
      response.end();
      return;
    }
    const name = hasSessions
      ? request.headers["x-mockvia-session"]?.toString() || undefined
      : undefined;
    const session = use(name);
    const found = choose(session, method, pathname, readJson(text));
    const { mock, outcome, matcher, response: chosen } = found;
    const reply = routes.find(({ id }) => id === mock)?.responses[chosen ?? ""];
    const status = reply ? (reply.status ?? 200) : 404;
    lastId += 1;
    log.push({
      id: lastId,
      method,
      url,
      ...(name === undefined ? {} : { session: name }),
      body: { text },
      status,
      durationMs: 1,
      ...found,
    });
    const way = `${mock} ${outcome} ${matcher ?? (outcome === "override" ? chosen : undefined)}`;
    for (const { counts } of new Set([shared, session])) {
      counts.set(way, (counts.get(way) ?? 0) + 1);
    }
    const by =
      outcome === "no-matcher"
        ? "none"
        : matcher === undefined
          ? outcome
          : `${outcome}=${matcher}`;
    response.writeHead(
      status,
      [
        ...Object.entries({ ...allow, "content-type": "application/json" }),
        ...(matchHeader
          ? [
              [
                "x-mockvia-match",
                mock === undefined
                  ? "none"
                  : [mock, by, ...(chosen ? [`response=${chosen}`] : [])].join(
                      "; ",
                    ),
              ],
            ]
          : []),
        ...(reply?.headers ?? []),
      ].flat(),
    );
    setTimeout(
      () => response.end(JSON.stringify(reply?.body ?? {})),
      reply?.delayMs ?? 0,
    );
  });
  const broken = new Map<string, { status: number; text: string }>();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const address = `http://127.0.0.1:${port}`;
  return {
    url: address,
    calls,
    log,
    overrides: shared.overrides,
    sessions,
    ended,
    refuse(path: string, status = 500, text = "") {
      broken.set(path, { status, text });
    },
    clearLog() {
      log.length = 0;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}

export type FakeMockvia = Awaited<ReturnType<typeof startMockvia>>;
