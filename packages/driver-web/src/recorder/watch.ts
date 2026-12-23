import type {
  FoundElement,
  LocatorTrial,
  PickedElement,
  WatchedSession,
  WatchMode,
  WatchOptions,
} from "@probevia/core";
import type { Locator, SimpleLocator } from "@probevia/schema";
import {
  type Frame,
  type Page,
  type Locator as PageLocator,
  type Request,
  selectors,
} from "playwright-core";
import { type ElementFacts, readElementFacts } from "../element-facts.js";
import { toPageLocator } from "../locate.js";
import { isPasswordField, locatorsOf } from "../page-snapshot.js";
import {
  type AgentConfig,
  type AgentMessage,
  installPageAgent,
  type PageAgent,
} from "./page-agent.js";
import { takePicture } from "./picture.js";

const agentGlobal = "__probeviaAgent";
const agentBinding = "__probeviaSend";
const engineName = "probevia";
const performTimeoutMs = 3000;
const readTimeoutMs = 3000;
const causedByActionMs = 5000;
const mostShown = 100;

type Agents = Record<string, PageAgent | undefined>;

let engineReady: Promise<void> | undefined;

/* v8 ignore start */
function createEngine() {
  const find = (selector: string) => {
    const agent = (globalThis as unknown as Agents).__probeviaAgent;
    const element = agent?.elements.get(Number(selector));
    return element?.isConnected ? element : undefined;
  };
  return {
    query: (_root: unknown, selector: string) => find(selector) ?? null,
    queryAll: (_root: unknown, selector: string) => {
      const element = find(selector);
      return element ? [element] : [];
    },
  };
}

function setPassing([name, passing]: readonly [string, boolean]) {
  const agent = (globalThis as unknown as Agents)[name];
  if (agent) agent.passing = passing;
}

function setAgentMode([name, mode]: readonly [string, WatchMode]) {
  const agent = (globalThis as unknown as Agents)[name];
  if (agent) agent.mode = mode;
}

function readFacts(element: Node, name: string) {
  return (globalThis as unknown as Agents)[name]?.facts(element as Element);
}

function showMatches(
  elements: Node[],
  { name, most }: { name: string; most: number },
) {
  (globalThis as unknown as Agents)[name]?.showMatches(
    elements.slice(0, most) as Element[],
  );
}
/* v8 ignore stop */

const ignored = () => {};

export function prepareWatching(): Promise<void> {
  engineReady ??= selectors.register(engineName, createEngine);
  return engineReady;
}

async function framePath(frame: Frame): Promise<string[]> {
  const parent = frame.parentFrame();
  if (!parent) return [];
  const outer = await framePath(parent);
  const element = await frame.frameElement();
  const facts = await element.evaluate(readElementFacts as never);
  return [...outer, (facts as ElementFacts).css];
}

function countNow(element: PageLocator): Promise<number> {
  return element.count().catch(() => 0);
}

type SessionParts = Omit<WatchedSession, "setMode" | "tryLocator">;

export class PageWatcher {
  readonly #page: Page;
  readonly #options: WatchOptions;
  readonly #known = new Map<string, Promise<FoundElement>>();
  readonly #documents = new WeakMap<Frame, number>();
  #documentCount = 0;
  #mode: WatchMode = "off";
  #work: Promise<unknown> = Promise.resolve();
  #lastActionAt = Date.now();
  #picked: { frame: Frame; id: number } | undefined;
  #fromAddressBar: Promise<boolean> | undefined;
  #closed = false;

  constructor(page: Page, options: WatchOptions) {
    this.#page = page;
    this.#options = options;
  }

  async start(): Promise<void> {
    const page = this.#page;
    const context = page.context();
    const { events, labels } = this.#options;
    await context.exposeBinding(
      agentBinding,
      (source, message: AgentMessage) =>
        source.page === page ? this.#receive(source.frame, message) : "off",
    );
    const config: AgentConfig = {
      global: agentGlobal,
      binding: agentBinding,
      labels,
    };
    await context.addInitScript(installPageAgent, config);
    context.on("page", () => events.problem("newTab"));
    page.on("dialog", (dialog) => {
      events.problem("dialog");
      dialog.dismiss().catch(ignored);
    });
    page.on("request", (request) => this.#requested(request));
    page.on("framenavigated", (frame) => this.#navigated(frame));
    page.on("close", () => {
      if (this.#closed) return;
      this.#closed = true;
      events.closed();
    });
  }

  extend(session: SessionParts): WatchedSession {
    return {
      ...session,
      execute: async (step, context) => {
        try {
          await session.execute(step, context);
        } finally {
          this.#lastActionAt = Date.now();
        }
      },
      setMode: (mode) => this.#setMode(mode),
      tryLocator: (locator) => this.#tryLocator(locator),
      close: () => {
        this.#closed = true;
        return session.close();
      },
    };
  }

  #receive(frame: Frame, message: AgentMessage): WatchMode | undefined {
    const { events } = this.#options;
    switch (message.type) {
      case "ready":
        this.#documentCount += 1;
        this.#documents.set(frame, this.#documentCount);
        return this.#mode;
      case "point":
        events.pointed({ kind: message.kind, name: message.name });
        return undefined;
      case "leave":
        events.pointed(undefined);
        return undefined;
      case "cancel":
        events.picked(undefined);
        return undefined;
      case "file":
        events.problem("file");
        return undefined;
      default:
        this.#lastActionAt = Date.now();
        this.#work = this.#work.then(() =>
          this.#handle(frame, message).catch(() => {
            if (!this.#closed) events.problem("lostElement");
          }),
        );
        return undefined;
    }
  }

  async #handle(
    frame: Frame,
    message: Exclude<
      AgentMessage,
      { type: "ready" | "point" | "leave" | "cancel" | "file" }
    >,
  ): Promise<void> {
    const { events } = this.#options;
    switch (message.type) {
      case "focus":
        await this.#remember(frame, message.id).catch(ignored);
        return;
      case "input": {
        const { id, text, password } = message;
        const element = await this.#remember(frame, id);
        const field = this.#keyOf(frame, id);
        events.action({ type: "type", element, field, text, password });
        return;
      }
      case "select": {
        const element = await this.#remember(frame, message.id);
        events.action({ type: "select", element, options: message.options });
        return;
      }
      case "press":
        return this.#press(frame, message);
      case "click":
        return this.#click(frame, message);
      case "pick": {
        const picked = await this.#describePicked(frame, message.id);
        this.#picked = { frame, id: message.id };
        events.picked(picked);
        return;
      }
    }
  }

  async #press(
    frame: Frame,
    { key, id }: Extract<AgentMessage, { type: "press" }>,
  ): Promise<void> {
    const { events } = this.#options;
    if (id === undefined) {
      events.action({ type: "press", key });
      await this.#passing(frame, () => this.#page.keyboard.press(key));
      return;
    }
    const element = await this.#remember(frame, id);
    events.action({ type: "press", key, element });
    await this.#passing(frame, () =>
      this.#at(frame, id).press(key, { timeout: performTimeoutMs }),
    );
  }

  async #click(
    frame: Frame,
    { ids, x, y }: Extract<AgentMessage, { type: "click" }>,
  ): Promise<void> {
    const { events } = this.#options;
    const visible: number[] = [];
    for (const id of ids) {
      if (await this.#at(frame, id).isVisible()) visible.push(id);
    }
    const id = visible[0] ?? (ids[0] as number);
    const element = await this.#describe(frame, id);
    events.action({ type: "click", element });
    const target = this.#at(frame, id);
    try {
      await target.hover({ timeout: performTimeoutMs });
    } catch {
      if (this.#closed || !(await countNow(target))) return;
      events.problem("blockedClick");
      const corner = await this.#cornerOf(frame);
      await this.#passing(frame, () =>
        this.#page.mouse.click(corner.x + x, corner.y + y),
      );
      return;
    }
    await this.#passing(frame, () =>
      target.click({ force: true, timeout: performTimeoutMs }),
    );
  }

  async #cornerOf(frame: Frame): Promise<{ x: number; y: number }> {
    if (!frame.parentFrame()) return { x: 0, y: 0 };
    const element = await frame.frameElement();
    return (await element.boundingBox()) ?? { x: 0, y: 0 };
  }

  async #passing(frame: Frame, act: () => Promise<void>): Promise<void> {
    const allow = (passing: boolean) =>
      frame
        .evaluate(setPassing, [agentGlobal, passing] as const)
        .catch(ignored);
    await allow(true);
    try {
      await act();
    } finally {
      this.#lastActionAt = Date.now();
      await allow(false);
    }
  }

  #at(frame: Frame, id: number): PageLocator {
    return frame.locator(`${engineName}=${id}`);
  }

  #keyOf(frame: Frame, id: number): string {
    return `${this.#documents.get(frame) ?? 0}:${id}`;
  }

  #remember(frame: Frame, id: number): Promise<FoundElement> {
    const key = this.#keyOf(frame, id);
    const known = this.#known.get(key);
    if (known) return known;
    const found = this.#describe(frame, id);
    this.#known.set(key, found);
    found.catch(() => this.#known.delete(key));
    return found;
  }

  async #describe(frame: Frame, id: number): Promise<FoundElement> {
    const element = this.#at(frame, id);
    const named = await element.evaluate(readFacts, agentGlobal, {
      timeout: readTimeoutMs,
    });
    const frames = await framePath(frame);
    const locators = await locatorsOf(this.#page, element, frames);
    if (locators.length === 0) this.#options.events.problem("weakLocator");
    const picture = await takePicture(this.#page, element);
    return {
      kind: named?.kind ?? "element",
      name: named?.name ?? "",
      locators,
      ...(picture ? { picture } : {}),
    };
  }

  async #describePicked(frame: Frame, id: number): Promise<PickedElement> {
    await this.#broadcast("off");
    const element = this.#at(frame, id);
    const found = await this.#describe(frame, id);
    const isField = ["field", "select"].includes(found.kind);
    const secret = isField && (await isPasswordField(element));
    const value =
      isField && !secret
        ? await element
            .inputValue({ timeout: readTimeoutMs })
            .catch(() => undefined)
        : undefined;
    const [text = ""] = await element.allInnerTexts();
    return {
      ...found,
      text:
        secret || value !== undefined ? "" : text.replace(/\s+/g, " ").trim(),
      ...(value === undefined ? {} : { value }),
      visible: await element.isVisible(),
      enabled: await element.isEnabled({ timeout: readTimeoutMs }),
    };
  }

  async #setMode(mode: WatchMode): Promise<void> {
    if (this.#mode === "pick" && mode !== "pick") {
      this.#options.events.pointed(undefined);
    }
    this.#mode = mode;
    await this.#broadcast(mode);
    await this.#work;
  }

  async #broadcast(mode: WatchMode): Promise<void> {
    await Promise.all(
      this.#page
        .frames()
        .map((frame) =>
          frame
            .evaluate(setAgentMode, [agentGlobal, mode] as const)
            .catch(ignored),
        ),
    );
  }

  async #tryLocator({
    fallback: _,
    ...locator
  }: Locator): Promise<LocatorTrial> {
    const wanted = locator as SimpleLocator;
    const found = toPageLocator(this.#page, wanted);
    const count = await found.count();
    await found
      .evaluateAll(showMatches, { name: agentGlobal, most: mostShown })
      .catch(ignored);
    return { count, better: count > 1 ? await this.#better(found) : [] };
  }

  async #better(found: PageLocator): Promise<SimpleLocator[]> {
    const picked = this.#picked;
    if (picked) {
      const { frame, id } = picked;
      const element = this.#at(frame, id);
      if ((await countNow(element)) === 1) {
        return locatorsOf(this.#page, element, await framePath(frame));
      }
    }
    const first = found.filter({ visible: true }).first();
    if ((await first.count()) === 0) return [];
    const handle = await first.elementHandle({ timeout: readTimeoutMs });
    const frame = (await handle?.ownerFrame()) ?? this.#page.mainFrame();
    return locatorsOf(this.#page, first, await framePath(frame));
  }

  #requested(request: Request): void {
    const isPage =
      request.isNavigationRequest() &&
      request.frame() === this.#page.mainFrame() &&
      !request.redirectedFrom();
    if (!isPage) return;
    this.#fromAddressBar = request.allHeaders().then(
      (headers) => headers["sec-fetch-site"] === "none",
      () => false,
    );
  }

  #navigated(frame: Frame): void {
    const fromAddressBar = this.#fromAddressBar;
    if (frame.parentFrame() || !fromAddressBar) return;
    this.#fromAddressBar = undefined;
    if (this.#mode === "off") return;
    const isRecent = Date.now() - this.#lastActionAt < causedByActionMs;
    const url = frame.url();
    this.#work = this.#work.then(async () => {
      if ((await fromAddressBar) || !isRecent) {
        this.#options.events.action({ type: "goto", url });
      }
    });
  }
}
