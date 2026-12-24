import { loadReleases, type ReleaseFeed } from "./releases";
import { sampleReleases } from "./sample-releases";

export type FeedEnv = {
  GITHUB_TOKEN?: string;
  NODE_ENV?: string;
  PROBEVIA_SAMPLE_RELEASES?: string;
  VERCEL?: string;
};

export async function readFeed(
  env: FeedEnv,
  get: typeof fetch = fetch,
  warn: (message: string) => void = console.warn,
): Promise<ReleaseFeed> {
  const allowSample =
    env.PROBEVIA_SAMPLE_RELEASES === "1" ||
    (env.NODE_ENV !== "production" && env.PROBEVIA_SAMPLE_RELEASES !== "0");
  try {
    return await loadReleases({
      fetch: get,
      token: env.GITHUB_TOKEN,
      allowSample,
      sample: sampleReleases,
    });
  } catch (error) {
    if (env.VERCEL) throw error;
    warn(String(error instanceof Error ? error.message : error));
    return allowSample
      ? { releases: sampleReleases(), sample: true }
      : { releases: [], sample: false };
  }
}

let cached: Promise<ReleaseFeed> | undefined;

export function releaseFeed(): Promise<ReleaseFeed> {
  cached ??= readFeed(process.env);
  return cached;
}
