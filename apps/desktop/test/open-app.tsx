import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createProject, type Driver } from "@probevia/core";
import {
  createHandlers,
  type EngineOptions,
} from "@probevia/engine-host/handlers";
import { type EngineServer, startServer } from "@probevia/engine-host/server";
import type { Step } from "@probevia/schema";
import {
  cleanup,
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, vi } from "vitest";
import { WebSocket } from "ws";
import { App } from "../src/app/app.js";
import type { FileDrop, Platform } from "../src/app/platform.js";
import { readSavedState } from "../src/app/saved-state.js";
import { i18next, startI18n } from "../src/i18n/index.js";

configure({
  asyncUtilTimeout: 5000,
  getElementError: (message, container) =>
    new Error(`${message?.split("\n")[0]}\n${container.textContent}`),
});

vi.stubGlobal("WebSocket", WebSocket);
vi.setConfig({ testTimeout: 30_000 });

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  cleanup();
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (!globalThis.IntersectionObserver) {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
}

export async function folder(files: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "probevia-app-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

export async function shop(files: Record<string, string> = {}, name = "shop") {
  const dir = await folder(files);
  const url = "https://shop.example.com";
  await createProject({
    dir,
    name,
    url,
    environments: { dev: url, staging: "https://staging.example.com" },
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

interface OpenOptions extends Partial<EngineOptions> {
  projects?: string[];
  saved?: Record<string, unknown>;
  language?: "th" | "en";
  platform?: Partial<Platform>;
  stayOnDashboard?: boolean;
  tokens?: Record<string, string>;
}

export async function openApp(options: OpenOptions = {}) {
  const {
    projects = [],
    saved,
    language,
    platform,
    stayOnDashboard,
    tokens,
    ...engine
  } = options;
  const token = "token";
  const servers: EngineServer[] = [];
  const kept = new Map(Object.entries(tokens ?? {}));
  const state = {
    projects: projects.map((path) => ({ path, name: "shop" })),
    current: projects[0],
    environments: {},
    ...saved,
  };
  const calls = {
    saved: undefined as unknown,
    title: "",
    theme: "",
    reports: [] as string[],
    shown: [] as string[],
    folder: undefined as string | undefined,
    csv: undefined as string | undefined,
    tests: [] as string[],
    drop: (_drop: FileDrop) => {},
    saveTo: undefined as string | undefined,
    fileNames: [] as string[],
    folderTitle: "",
  };
  cleanups.push(() => Promise.all(servers.map((server) => server.close())));
  await startI18n(language ?? "th");
  await i18next.changeLanguage(language ?? "th");
  const app = render(
    <App
      saved={readSavedState(state)}
      platform={{
        connectEngine: async () => {
          const server = await startServer(token, (send, files) =>
            createHandlers(
              {
                version: "9.9.9",
                driver: fakeDriver(),
                processEnv: {},
                isBrowserInstalled: () => true,
                downloadBrowser: async () => true,
                cli: ["/app/node", "/app/cli.mjs"],
                ...engine,
              },
              send,
              files,
            ),
          );
          servers.push(server);
          return { port: server.port, token };
        },
        loadState: async () => state,
        saveState: async (next) => {
          calls.saved = next;
        },
        pickFolder: async (title) => {
          calls.folderTitle = title;
          return calls.folder;
        },
        pickCsvFile: async () => calls.csv,
        pickTestFiles: async () => calls.tests,
        onFileDrop: (listener) => {
          calls.drop = listener;
          return () => {
            calls.drop = () => {};
          };
        },
        pickSaveFile: async (name) => {
          calls.fileNames.push(name);
          return calls.saveTo;
        },
        showInFolder: async (path) => {
          calls.shown.push(path);
        },
        openReport: async (path) => {
          calls.reports.push(path);
        },
        readMockviaToken: async (server) => kept.get(server) ?? null,
        saveMockviaToken: async (server, token) => {
          kept.set(server, token);
        },
        deleteMockviaToken: async (server) => {
          kept.delete(server);
        },
        setTheme: async (theme) => {
          calls.theme = theme;
        },
        setTitle: async (title) => {
          calls.title = title;
        },
        appVersion: async () => ({ version: "0.1.0", canUpdate: false }),
        findUpdate: async () => null,
        installUpdate: async () => {},
        ...platform,
      }}
    />,
  );
  const user = userEvent.setup();
  if (!stayOnDashboard && screen.queryByRole("navigation")) {
    await user.click(nav(language === "en" ? "Tests" : "เทสต์ทั้งหมด"));
  }
  return { ...app, calls, kept, servers, user };
}

export async function button(name: string | RegExp) {
  await screen.findByRole("button", { name });
  return waitFor(() => {
    const found = screen.getByRole<HTMLButtonElement>("button", { name });
    if (found.disabled) throw new Error(`${name} is disabled`);
    return found;
  });
}

export const nav = (name: string) =>
  within(screen.getByRole("navigation")).getByRole("button", { name });

export const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  field: string,
  option: string,
  index = 0,
) => {
  const box = (await screen.findAllByRole("combobox", { name: field }))[index];
  await user.click(box as HTMLElement);
  await user.click(await screen.findByRole("option", { name: option }));
};

export const typeInto = async (
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  text: string,
) => {
  await user.clear(field);
  await user.type(field, `${text.replace(/[{[]/g, "$&$&")}{Enter}`);
};
