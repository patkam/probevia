import { downloadableBrowserSchema } from "@probevia/schema";

export const testedBrowser = downloadableBrowserSchema.parse(
  process.env.PROBEVIA_TEST_BROWSER ?? "chromium",
);

export const newBrowserStepMs = 20_000;
export const newBrowserTestMs = 30_000;
