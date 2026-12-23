import { browserSchema } from "@probevia/schema";

export const testedBrowser = browserSchema.parse(
  process.env.PROBEVIA_TEST_BROWSER ?? "chromium",
);
