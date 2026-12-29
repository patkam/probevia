import { EventEmitter } from "node:events";
import { afterEach } from "vitest";
import {
  type Driver,
  type InterceptedReply,
  type PrepareOptions,
  prepareRun,
  type RequestInterceptor,
  type RunEvents,
  type RunOptions,
  run,
} from "../src/index.js";
import {
  type FakeMockvia,
  type FakeMockviaOptions,
  startMockvia,
} from "./fake-mockvia.js";
import { project } from "./helpers.js";

const servers: FakeMockvia[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

export async function mockvia(options?: FakeMockviaOptions) {
  const server = await startMockvia(options);
  servers.push(server);
  return server;
}

export interface Sent {
  method?: string;
  url: string;
  body?: unknown;
  type?: string;
}

export const api = "https://api.example.com";
export const right = { username: "demo", password: "1234" };
export const login = (body: unknown = right): Sent => ({
  method: "POST",
  url: `${api}/login`,
  body,
});

export function send(
  interceptor: RequestInterceptor | undefined,
  { method = "GET", url, body, type = "application/json" }: Sent,
): Promise<InterceptedReply> | undefined {
  if (!interceptor?.matches(url)) return undefined;
  return interceptor.handle({
    method,
    url,
    headers: { "content-type": type, host: "api.example.com", ":path": "/" },
    ...(body === undefined
      ? {}
      : {
          body: Buffer.from(
            typeof body === "string" ? body : JSON.stringify(body),
          ),
        }),
  });
}

export function browser(pages: Record<string, Sent[]>) {
  const replies: (InterceptedReply | undefined)[] = [];
  const driver: Driver = {
    open: async ({ intercept }) => ({
      execute: async (step) => {
        if (!("goto" in step)) return;
        for (const sent of pages[step.goto] ?? []) {
          replies.push(await send(intercept, sent));
        }
      },
      screenshot: async () => new Uint8Array(),
      close: async () => {},
    }),
  };
  return { driver, replies };
}

export const configOf = (url: string, extra = "") => `version: 1
name: shop
targets: { web: { baseUrl: "https://shop.example.com" } }
settings: { timeout: 300ms, capture: { screenshots: off } }
mockvia:
  url: ${url}
  intercept: ["${api}/**"]
${extra}`;

export interface RunSetup {
  url: string;
  steps: string;
  config?: string;
  test?: string;
  files?: Record<string, string>;
  options?: Partial<PrepareOptions>;
}

export async function prepare({
  url,
  steps,
  config,
  test,
  files,
  options,
}: RunSetup) {
  const cwd = await project({
    "probevia.config.yaml": configOf(url, config),
    "tests/a.probe.yaml": `name: a\n${test ?? ""}steps:\n${steps}`,
    ...files,
  });
  return prepareRun({ cwd, ...options });
}

export async function runWith(
  setup: RunSetup,
  pages: Record<string, Sent[]> = {},
  options: RunOptions = {},
) {
  const { driver, replies } = browser(pages);
  const events: RunEvents = new EventEmitter();
  const warnings: string[] = [];
  events.on("warning", (message) => warnings.push(message));
  const result = await run(await prepare(setup), driver, {
    events,
    ...options,
  });
  return { result, test: result.tests[0], replies, warnings };
}

export const open = '  - goto: "/"\n';
export const at = "https://shop.example.com/";
export const pages = (...sent: Sent[]) => ({ "/": sent, [at]: sent });
