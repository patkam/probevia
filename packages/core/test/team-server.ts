import dns from "node:dns";
import { afterEach, vi } from "vitest";
import { type FakeMockviaOptions, startMockvia } from "./fake-mockvia.js";

export const token = "team-token-0123456789";

const closing: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const close of closing.splice(0)) await close();
});

function resolveTeamName(): void {
  const lookup = dns.lookup;
  const spy = vi
    .spyOn(dns, "lookup")
    .mockImplementation(((host: string, ...rest: unknown[]) =>
      Reflect.apply(lookup, dns, [
        host === "mock.team" ? "127.0.0.1" : host,
        ...rest,
      ])) as typeof dns.lookup);
  closing.push(async () => spy.mockRestore());
}

export async function teamServer(options: FakeMockviaOptions = {}) {
  resolveTeamName();
  const server = await startMockvia({ sessions: true, token, ...options });
  closing.push(server.close);
  const url = server.url.replace("127.0.0.1", "mock.team");
  server.refuse("health", 200, JSON.stringify({ project: "shop-demo", url }));
  return { ...server, url };
}
