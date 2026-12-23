import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, expect, it } from "vitest";
import { claimStdout, serveStdio } from "../src/index.js";
import { removeFolder } from "./helpers.js";

let project: string;

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "probevia-mcp-"));
});

afterEach(() => removeFolder(project));

function serve(stopped?: AbortSignal) {
  const input = new PassThrough();
  const output = new PassThrough();
  const served = serveStdio({
    project,
    version: "1",
    driver: { open: () => Promise.reject(new Error("no browser")) },
    input,
    output,
    ...(stopped ? { stopped } : {}),
  });
  return { input, output, served };
}

const ping = `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`;

it("answers over streams until the client closes them", async () => {
  const { input, output, served } = serve();
  input.write(ping);
  const [line] = await output.take(1).toArray();
  expect(JSON.parse(String(line))).toEqual({
    jsonrpc: "2.0",
    id: 1,
    result: {},
  });
  input.end();
  await served;
});

it("ends when it is told to stop or the client is gone", async () => {
  const stop = new AbortController();
  const running = serve(stop.signal);
  stop.abort();
  await running.served;
  await serve(AbortSignal.abort()).served;
  const gone = serve();
  gone.output.destroy(new Error("EPIPE"));
  await gone.served;
});

it("keeps stray prints away from the protocol", async () => {
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const protocol = claimStdout(
    stdout as unknown as NodeJS.WriteStream,
    stderr as unknown as NodeJS.WriteStream,
  );
  stdout.write("stray");
  await new Promise((resolve) => protocol.write("message", resolve));
  expect(String(stdout.read())).toBe("message");
  expect(String(stderr.read())).toBe("stray");
});
