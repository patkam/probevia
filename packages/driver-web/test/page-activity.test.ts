import { EventEmitter } from "node:events";
import type { Page } from "playwright-core";
import { expect, it } from "vitest";
import { PageActivity } from "../src/page-activity.js";

it("waits for a request that is reported a little after its step", async () => {
  const page = new EventEmitter();
  const activity = new PageActivity(page as unknown as Page);
  const request = {};
  let finished = false;

  activity.expectRequests();
  setTimeout(() => page.emit("request", request), 20);
  setTimeout(() => {
    finished = true;
    page.emit("requestfinished", request);
  }, 150);
  await activity.settle(2000);

  expect(finished).toBe(true);
});

it("does not wait when no step could have started a request", async () => {
  const activity = new PageActivity(new EventEmitter() as unknown as Page);
  const started = performance.now();

  await activity.settle(2000);

  expect(performance.now() - started).toBeLessThan(40);
});
