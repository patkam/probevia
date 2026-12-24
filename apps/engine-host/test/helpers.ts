import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  createProject,
  type Driver,
  type EnvironmentVariables,
} from "@probevia/core";
import {
  EngineClient,
  type EngineEvent,
  type EngineSocket,
  subprotocolsOf,
} from "@probevia/protocol";
import type { Step } from "@probevia/schema";
import { afterEach, vi } from "vitest";
import { createHandlers, type EngineOptions } from "../src/handlers.js";
import { startServer } from "../src/server.js";

vi.setConfig({ testTimeout: 30_000 });

export const token = "secret-token";
const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

export async function folder(files: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "probevia-engine-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  await writeFiles(dir, files);
  return dir;
}

export async function writeFiles(dir: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
}

export async function shop(files: Record<string, string> = {}) {
  const dir = await folder(files);
  await createProject({
    dir,
    name: "shop",
    url: "https://shop.example.com",
    environments: {
      dev: "https://shop.example.com",
      staging: "https://staging.example.com",
    },
  });
  return dir;
}

export function fakeDriver(
  execute: (step: Step) => Promise<void> = async () => {},
): Driver {
  return {
    open: async () => ({
      execute,
      screenshot: async () => new Uint8Array(),
      close: async () => {},
    }),
  };
}

export async function connect(port: number, givenToken = token) {
  const protocols = subprotocolsOf(givenToken);
  const socket = new WebSocket(`ws://127.0.0.1:${port}`, protocols);
  const client = await EngineClient.connect(socket as unknown as EngineSocket);
  cleanups.push(() => client.close());
  const events: EngineEvent[] = [];
  const waiting = new Set<() => void>();
  client.onEvent((event) => {
    events.push(event);
    for (const check of waiting) check();
  });
  const next = <Type extends EngineEvent["type"]>(type: Type) =>
    new Promise<Extract<EngineEvent, { type: Type }>>((resolve) => {
      const check = () => {
        const found = events.find((event) => event.type === type);
        if (!found) return;
        waiting.delete(check);
        resolve(found as Extract<EngineEvent, { type: Type }>);
      };
      waiting.add(check);
      check();
    });
  return { client, events, next };
}

export async function engine(
  options: Partial<EngineOptions> & { processEnv?: EnvironmentVariables } = {},
) {
  const server = await startServer(token, (send, files) =>
    createHandlers(
      {
        version: "1.2.3",
        driver: fakeDriver(),
        processEnv: {},
        isBrowserInstalled: () => false,
        downloadBrowser: async () => true,
        cli: ["/app/node", "/app/cli.mjs"],
        ...options,
      },
      send,
      files,
    ),
  );
  cleanups.push(() => server.close());
  return { server, ...(await connect(server.port)) };
}

export async function seenChange(
  next: (type: "projectChanged") => Promise<EngineEvent>,
  change: () => Promise<void>,
): Promise<EngineEvent> {
  await change();
  const timer = setInterval(change, 1000);
  return next("projectChanged").finally(() => clearInterval(timer));
}
