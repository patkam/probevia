import http from "node:http";
import https from "node:https";
import type { InterceptedRequest } from "./driver.js";

export interface ForwardedReply {
  status: number;
  headers: [string, string][];
  body: Uint8Array;
}

const sessionHeader = "x-mockvia-session";
const notForwarded = new Set([
  "accept-encoding",
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "transfer-encoding",
]);
const notReturned = new Set([
  "connection",
  "content-length",
  "keep-alive",
  "transfer-encoding",
]);

function headersToSend(
  headers: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) => !name.startsWith(":") && !notForwarded.has(name),
    ),
  );
}

export function pathOf(url: string): string {
  const { pathname, search } = new URL(url);
  return `${pathname}${search}`;
}

export interface ForwardOptions {
  signal: AbortSignal;
  session?: string | undefined;
}

export function forwardRequest(
  server: string,
  { method, url, headers, body }: InterceptedRequest,
  { signal, session }: ForwardOptions,
): Promise<ForwardedReply> {
  const target = new URL(`${server.replace(/\/+$/, "")}${pathOf(url)}`);
  const { request } = target.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const sent = request(
      target,
      {
        method,
        signal,
        headers: {
          ...headersToSend(headers),
          ...(session === undefined ? {} : { [sessionHeader]: session }),
          ...(body ? { "content-length": String(body.byteLength) } : {}),
        },
      },
      (reply) => {
        const chunks: Buffer[] = [];
        reply.on("data", (chunk: Buffer) => chunks.push(chunk));
        reply.on("error", reject);
        reply.on("end", () => {
          const names = reply.rawHeaders.filter((_, index) => index % 2 === 0);
          resolve({
            status: reply.statusCode as number,
            headers: names
              .map((name, index): [string, string] => [
                name.toLowerCase(),
                reply.rawHeaders[index * 2 + 1] as string,
              ])
              .filter(([name]) => !notReturned.has(name)),
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    sent.on("error", reject);
    sent.end(body);
  });
}
