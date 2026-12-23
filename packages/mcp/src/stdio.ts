import type { Readable, Writable } from "node:stream";
import { Writable as WritableStream } from "node:stream";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer, type McpOptions } from "./server.js";

export interface StdioOptions extends McpOptions {
  input: Readable;
  output: Writable;
  stopped?: AbortSignal;
}

export function claimStdout(
  stdout: NodeJS.WriteStream,
  stderr: NodeJS.WriteStream,
): Writable {
  const write = stdout.write.bind(stdout) as (
    chunk: Uint8Array,
    done: (error?: Error | null) => void,
  ) => boolean;
  stdout.write = stderr.write.bind(stderr) as typeof stdout.write;
  return new WritableStream({
    write: (chunk, _encoding, done) => {
      write(chunk, done);
    },
  });
}

export async function serveStdio({
  input,
  output,
  stopped,
  ...options
}: StdioOptions): Promise<void> {
  const { server, close } = createServer(options);
  const ended = new Promise<void>((resolve) => {
    const finish = () => resolve();
    input.once("end", finish);
    input.once("close", finish);
    output.once("error", finish);
    stopped?.addEventListener("abort", finish, { once: true });
    if (stopped?.aborted) finish();
  });
  await server.connect(new StdioServerTransport(input, output));
  await ended;
  await close();
}
