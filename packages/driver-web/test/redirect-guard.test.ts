import { EventEmitter } from "node:events";
import { refusalFor } from "@probevia/core";
import type { Page } from "playwright-core";
import { expect, it } from "vitest";
import { NavigationGuard } from "../src/navigation-guard.js";

type Handler = (route: object) => Promise<void>;

async function install() {
  const visited: string[] = [];
  const mainFrame = { parentFrame: () => null };
  let handler: Handler = async () => {};
  const page = Object.assign(new EventEmitter(), {
    mainFrame: () => mainFrame,
    goto: async (url: string) => {
      visited.push(url);
      throw new Error("closed");
    },
    context: () => ({
      route: async (_pattern: string, handle: Handler) => {
        handler = handle;
      },
      browser: () => ({ browserType: () => ({ name: () => "firefox" }) }),
    }),
  });
  const guard = await NavigationGuard.install(page as unknown as Page, (url) =>
    refusalFor(url, ["shop.example.com"]),
  );
  const navigate = (url: string, redirectedFrom: object | null) =>
    page.emit("request", {
      url: () => url,
      frame: () => mainFrame,
      isNavigationRequest: () => true,
      redirectedFrom: () => redirectedFrom,
    });
  return { guard, visited, navigate, open: (route: object) => handler(route) };
}

it("leaves the page when a redirect that it cannot stop goes elsewhere", async () => {
  const { guard, visited, navigate } = await install();
  navigate("https://shop.example.com/next", {});
  navigate("https://other.example.com/", null);
  expect(visited).toEqual([]);
  guard.check();
  navigate("https://other.example.com/", {});
  expect(visited).toEqual(["about:blank"]);
  expect(() => guard.check()).toThrow("ไม่อนุญาตให้เปิด other.example.com");
  expect(() => guard.check()).not.toThrow();
});

it("closes a new window whose site does not answer", async () => {
  const { guard, open } = await install();
  const reasons: string[] = [];
  await open({
    request: () => ({
      url: () => "https://shop.example.com/",
      isNavigationRequest: () => true,
      frame: () => {
        throw new Error("the window has no frame yet");
      },
    }),
    fetch: () => Promise.reject(new Error("no answer")),
    abort: async (reason: string) => {
      reasons.push(reason);
      throw new Error("the window is gone");
    },
  });
  expect(reasons).toEqual(["failed"]);
  guard.check();
});
