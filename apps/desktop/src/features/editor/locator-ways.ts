import type { Locator } from "@probevia/schema";

export const locatorWays = [
  "role",
  "text",
  "label",
  "placeholder",
  "testId",
  "css",
] as const;

export type LocatorWay = (typeof locatorWays)[number];

export const commonRoles = [
  "button",
  "link",
  "textbox",
  "checkbox",
  "radio",
  "combobox",
  "heading",
  "img",
  "tab",
  "menuitem",
  "option",
  "listitem",
  "row",
  "cell",
  "dialog",
  "alert",
  "status",
  "switch",
  "searchbox",
  "spinbutton",
] as const;

export const isCommonRole = (
  role: string,
): role is (typeof commonRoles)[number] =>
  commonRoles.some((common) => common === role);

const namedRoles: readonly string[] = [
  "button",
  "link",
  "textbox",
  "heading",
  "checkbox",
];

export function wayOf(locator: Locator): LocatorWay {
  return locatorWays.find((way) => way in locator) ?? "role";
}

export function nameOf(locator: Locator): string {
  if ("role" in locator) return locator.name ?? "";
  if ("text" in locator) return locator.text;
  if ("label" in locator) return locator.label;
  if ("placeholder" in locator) return locator.placeholder;
  return "testId" in locator ? locator.testId : locator.css;
}

const namePart = (role: string, name: string) =>
  name === "" && !namedRoles.includes(role) ? {} : { name };

function build(
  locator: Locator,
  way: LocatorWay,
  name: string,
  role = "button",
): Locator {
  const others = Object.fromEntries(
    Object.entries(locator).filter(
      ([key]) =>
        key !== "name" && !locatorWays.some((candidate) => candidate === key),
    ),
  );
  if (way === "testId" || way === "css") delete others.exact;
  const own =
    way === "role" ? { role, ...namePart(role, name) } : { [way]: name };
  return { ...own, ...others } as Locator;
}

const roleOf = (locator: Locator) =>
  "role" in locator ? locator.role : undefined;

export function withWay(locator: Locator, way: LocatorWay): Locator {
  return build(locator, way, nameOf(locator), roleOf(locator));
}

export function withName(locator: Locator, name: string): Locator {
  return build(locator, wayOf(locator), name, roleOf(locator));
}

export function withRole(locator: Locator, role: string): Locator {
  return build(locator, "role", nameOf(locator), role);
}

export function withExact(locator: Locator, exact: boolean): Locator {
  const { exact: _exact, ...others } = locator as Locator & {
    exact?: boolean;
  };
  return (exact ? { ...others, exact } : others) as Locator;
}
