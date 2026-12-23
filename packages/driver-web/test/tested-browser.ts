import { browserSchema } from "@probevia/schema";

export const testedBrowser = browserSchema.parse(
  process.env.PROBEVIA_TEST_BROWSER ?? "chromium",
);

export const newBrowserStepMs = 20_000;
export const newBrowserTestMs = 30_000;
