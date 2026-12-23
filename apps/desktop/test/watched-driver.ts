import type {
  FoundElement,
  LocatorTrial,
  PickedElement,
  WatchOptions,
} from "@probevia/core";
import type { Locator, Step } from "@probevia/schema";
import { fakeDriver } from "./open-app.js";

export const picture = Buffer.from("picture");

export const search: FoundElement = {
  kind: "button",
  name: "ค้นหา",
  locators: [{ role: "button", name: "ค้นหา" }, { css: "form > button" }],
  picture,
};

export const picked = (
  changes: Partial<PickedElement> = {},
): PickedElement => ({
  ...search,
  text: "ค้นหา",
  visible: true,
  enabled: true,
  ...changes,
});

export function watchedDriver(
  tryLocator: (locator: Locator) => LocatorTrial = () => ({
    count: 1,
    better: [],
  }),
) {
  const opened: WatchOptions[] = [];
  const modes: string[] = [];
  const executed: Step[] = [];
  return {
    opened,
    modes,
    executed,
    driver: {
      ...fakeDriver(),
      watch: async (options: WatchOptions) => {
        opened.push(options);
        return {
          execute: async (step: Step) => {
            executed.push(step);
          },
          screenshot: async () => new Uint8Array(),
          setMode: async (mode: string) => {
            modes.push(mode);
          },
          tryLocator: async (locator: Locator) => tryLocator(locator),
          close: async () => {},
        };
      },
    },
    events: () => {
      const last = opened.at(-1);
      if (!last) throw new Error("not opened");
      return last.events;
    },
  };
}
