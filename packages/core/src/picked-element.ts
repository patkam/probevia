import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator } from "@probevia/schema";
import type { ProjectContext } from "./config.js";
import type { FoundElement, NamedElement, PickedElement } from "./driver.js";
import { withFallback, writeLocators, writeText } from "./literal-text.js";

export const thumbnailsFolder = ".probevia/thumbs";

const mostFallbacks = 3;

export interface PickedForStep extends NamedElement {
  locator: Locator;
  text: string;
  value?: string;
  visible: boolean;
  enabled: boolean;
  thumbnail?: string;
}

export function locatorOf(
  { locators }: FoundElement,
  project: ProjectContext,
): Locator {
  const [primary, ...others] = writeLocators(locators, project);
  if (!primary) throw new Error("no locator");
  return withFallback([primary, ...others], mostFallbacks) as Locator;
}

export async function saveThumbnail(
  picture: Uint8Array | undefined,
  { config: { root } }: ProjectContext,
): Promise<string | undefined> {
  if (!picture) return undefined;
  const hash = createHash("sha256").update(picture).digest("hex");
  const path = `${thumbnailsFolder}/${hash.slice(0, 16)}.png`;
  await mkdir(join(root, thumbnailsFolder), { recursive: true });
  await writeFile(join(root, path), picture);
  return path;
}

export async function toPickedForStep(
  element: PickedElement,
  project: ProjectContext,
): Promise<PickedForStep> {
  const { kind, name, text, value, visible, enabled, picture } = element;
  const thumbnail = await saveThumbnail(picture, project);
  return {
    kind,
    name: project.secrets.mask(name),
    locator: locatorOf(element, project),
    text: writeText(text, project),
    ...(value === undefined ? {} : { value: writeText(value, project) }),
    visible,
    enabled,
    ...(thumbnail === undefined ? {} : { thumbnail }),
  };
}
