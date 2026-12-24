import type { PageSnapshot, SnapshotOptions } from "@probevia/core";
import type { SimpleLocator } from "@probevia/schema";
import type {
  ElementHandle,
  Page,
  Locator as PageLocator,
} from "playwright-core";
import {
  type ElementFacts,
  isOnlyMatch,
  readElementFacts,
} from "./element-facts.js";
import { find, framesOf, targetOf, toPageLocator } from "./locate.js";
import { StepClock } from "./poll.js";

interface AriaNode {
  role: string;
  name?: string;
  text?: string;
  ref?: string;
  cursor?: string;
  checked?: boolean | "mixed";
  disabled?: boolean;
  expanded?: boolean;
  selected?: boolean;
  pressed?: boolean | "mixed";
  children?: AriaChild[];
}

type AriaChild = AriaNode | string;

interface Line {
  text: string;
  node?: AriaNode;
}

const interactiveRoles = new Set([
  "button",
  "checkbox",
  "combobox",
  "link",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
]);
const valueRoles = new Set(["textbox", "searchbox", "spinbutton", "slider"]);
const shownRoles = new Set(["heading", "alert", "dialog", "status", "img"]);
const states = [
  "checked",
  "disabled",
  "expanded",
  "selected",
  "pressed",
] as const;
const singleLineRoles = new Set([
  "caption",
  "definition",
  "listitem",
  "paragraph",
  "row",
  "term",
]);
const unnamedRoles = new Set(["generic", "text", "paragraph"]);
const longestText = 200;
const longestLocatorText = 80;
const hiddenValue = "••••";
const readTimeoutMs = 5000;

const ignore = async () => {};

function clip(text: string): string {
  const characters = [...text.replace(/\s+/g, " ").trim()];
  return characters.length > longestText
    ? `${characters.slice(0, longestText).join("")}…`
    : characters.join("");
}

export function estimateTokens(text: string): number {
  const plain = [...text].filter((char) => char.charCodeAt(0) < 128).length;
  return Math.ceil(plain / 3 + ([...text].length - plain) * 1.2);
}

function textOf(child: AriaChild): string {
  if (typeof child === "string") return child;
  const { name, text, children = [] } = child;
  return [name ?? "", text ?? "", ...(name ? [] : children.map(textOf))]
    .filter(Boolean)
    .join(" ");
}

function hasInteractive({ children = [] }: AriaNode): boolean {
  return children.some(
    (child) =>
      typeof child !== "string" &&
      (isInteractive(child) || hasInteractive(child)),
  );
}

function isInteractive(node: AriaNode): boolean {
  return (
    node.ref !== undefined &&
    (interactiveRoles.has(node.role) ||
      (node.cursor === "pointer" && !hasInteractive(node)))
  );
}

function holdsBlocks({ role, name, children = [] }: AriaNode): boolean {
  return (
    !singleLineRoles.has(role) &&
    !name &&
    children.some((child) => typeof child !== "string")
  );
}

function flatten(children: readonly AriaChild[]): Line[] {
  return children.flatMap((child): Line[] => {
    if (typeof child === "string") return [{ text: clip(child) }];
    if (isInteractive(child)) return [{ text: "", node: child }];
    const { role, name, text, children: inner = [] } = child;
    if (role === "iframe") {
      return [{ text: "iframe (ใช้ element ข้างในไม่ได้)" }];
    }
    if (hasInteractive(child) || holdsBlocks(child)) {
      return [
        ...(name ? [{ text: `${role} "${clip(name)}"` }] : []),
        ...flatten(inner),
      ];
    }
    const content = clip(
      [text ?? "", ...inner.map(textOf)].filter(Boolean).join(" "),
    );
    const shown = [
      shownRoles.has(role) || (name && !unnamedRoles.has(role)) ? role : "",
      name ? `"${clip(name)}"` : "",
      content === name ? "" : content,
    ]
      .filter(Boolean)
      .join(" ");
    return shown === "" || shown === role ? [] : [{ text: shown }];
  });
}

function candidatesFor(
  { role, name }: Pick<AriaNode, "role" | "name">,
  facts: ElementFacts,
): SimpleLocator[] {
  const short = (text: string | undefined): text is string =>
    text !== undefined && text !== "" && text.length <= longestLocatorText;
  const { label, placeholder, testId, text, css } = facts;
  const pairs = (locator: SimpleLocator) => [
    locator,
    { ...locator, exact: true } as SimpleLocator,
  ];
  return [
    ...(short(name) && !unnamedRoles.has(role) ? pairs({ role, name }) : []),
    ...(short(label) ? pairs({ label }) : []),
    ...(short(placeholder) ? pairs({ placeholder }) : []),
    ...(testId ? [{ testId }] : []),
    ...(short(text) ? pairs({ text }) : []),
    { css },
  ];
}

const kindOf = (locator: SimpleLocator) => Object.keys(locator)[0];

async function workingLocators(
  page: Page,
  element: ElementHandle<Element>,
  candidates: readonly SimpleLocator[],
  most: number,
): Promise<SimpleLocator[]> {
  const working: SimpleLocator[] = [];
  for (const candidate of candidates) {
    if (working.length >= most) break;
    if (working.some((other) => kindOf(other) === kindOf(candidate))) continue;
    const works = await toPageLocator(page, candidate).evaluateAll(
      isOnlyMatch as never,
      element,
    );
    if (works) working.push(candidate);
  }
  return working;
}

async function handleOf(locator: PageLocator) {
  const handle = await locator.elementHandle({ timeout: readTimeoutMs });
  return handle as ElementHandle<Element>;
}

async function describeInteractive(
  page: Page,
  node: AriaNode,
): Promise<string | undefined> {
  const { role, name, text, children = [] } = node;
  let facts: ElementFacts;
  let locator: SimpleLocator | undefined;
  try {
    const element = await handleOf(page.locator(`aria-ref=${node.ref}`));
    facts = await element.evaluate(readElementFacts);
    const candidates = candidatesFor(node, facts);
    [locator] = await workingLocators(page, element, candidates, 1);
    await element.dispose();
  } catch {
    return undefined;
  }
  const options = children.filter(
    (child): child is AriaNode =>
      typeof child !== "string" && child.role === "option",
  );
  const active = states.filter((state) => node[state]);
  const value = facts.password ? hiddenValue : clip(text ?? "");
  const content = name ?? textOf(node);
  return [
    role === "generic" ? "clickable" : role,
    content ? `"${clip(content)}"` : "",
    valueRoles.has(role) && text ? `value "${value}"` : "",
    options.length > 0
      ? `options ${options
          .map(({ name: option = "", selected }) =>
            selected ? `"${option}" (เลือกอยู่)` : `"${option}"`,
          )
          .join(", ")}`
      : "",
    ...active.map((state) => `[${state}]`),
    locator ? `→ ${JSON.stringify(locator)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function readSnapshot(
  page: Page,
  { maxTokens, from }: SnapshotOptions,
): Promise<PageSnapshot> {
  const tree = (await page.ariaSnapshotJSON({
    mode: "ai",
    timeout: readTimeoutMs,
  })) as unknown as AriaChild[];
  const all = flatten(tree);
  const lines: string[] = [];
  const snapshot = { url: page.url(), title: await page.title(), lines };
  let left =
    maxTokens - estimateTokens(snapshot.url) - estimateTokens(snapshot.title);
  for (const [index, { node, text }] of all.entries()) {
    if (index < from) continue;
    const line = node ? await describeInteractive(page, node) : text;
    if (!line) continue;
    const shown = `- ${line}`;
    left -= estimateTokens(shown) + 1;
    if (left < 0 && lines.length > 0) return { ...snapshot, next: index };
    lines.push(shown);
  }
  return snapshot;
}

export async function suggestLocators(
  page: Page,
  locator: SimpleLocator,
  timeoutMs: number,
): Promise<SimpleLocator[]> {
  const clock = new StepClock({
    signal: AbortSignal.timeout(timeoutMs),
    timeoutMs,
    usedFallback: ignore,
    attachScreenshot: ignore,
    saveValue: ignore,
    saveDownload: ignore,
  });
  const { element } = await find(targetOf(page, locator), clock);
  return locatorsOf(page, element, framesOf(locator)).catch(() => []);
}

const withFrame = (locator: SimpleLocator, frames: readonly string[]) => {
  if (frames.length === 0) return locator;
  const frame = frames.length === 1 ? (frames[0] as string) : [...frames];
  return { ...locator, frame } as SimpleLocator;
};

export async function locatorsOf(
  page: Page,
  element: PageLocator,
  frames: readonly string[],
): Promise<SimpleLocator[]> {
  const [node] = (await element.ariaSnapshotJSON({
    timeout: readTimeoutMs,
  })) as unknown as AriaChild[];
  const handle = await handleOf(element);
  try {
    const facts = await handle.evaluate(readElementFacts);
    const described = typeof node === "object" ? node : { role: "generic" };
    const candidates = candidatesFor(described, facts).map((candidate) =>
      withFrame(candidate, frames),
    );
    return await workingLocators(page, handle, candidates, candidates.length);
  } finally {
    await handle.dispose();
  }
}

export async function isPasswordField(element: PageLocator): Promise<boolean> {
  const type = await element
    .getAttribute("type", { timeout: readTimeoutMs })
    .catch(() => null);
  return type?.toLowerCase() === "password";
}
