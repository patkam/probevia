import { timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type EngineEvent,
  isMethod,
  type MethodHandlers,
  methodParams,
  type RpcNotification,
  type RpcResponse,
  subprotocol,
  tokenIn,
} from "@probevia/protocol";
import { WebSocketServer } from "ws";
import { z } from "zod";
import { toFailure } from "./failures.js";
import { FileShare } from "./file-share.js";

const host = "127.0.0.1";
const requestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.int(),
  method: z.string(),
  params: z.unknown().optional(),
});

export interface EngineServer {
  port: number;
  close(): Promise<void>;
}

function sameToken(expected: string, given: string | undefined): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(given ?? "");
  return left.length === right.length && timingSafeEqual(left, right);
}

async function answer(
  handlers: MethodHandlers,
  text: string,
): Promise<RpcResponse> {
  let id: number | null = null;
  try {
    const request = requestSchema.parse(JSON.parse(text));
    id = request.id;
    const { method } = request;
    if (!isMethod(method)) throw new z.ZodError([]);
    const params = methodParams[method].parse(request.params ?? {});
    const handle = handlers[method] as (value: unknown) => Promise<unknown>;
    return { jsonrpc: "2.0", id, result: await handle(params) };
  } catch (error) {
    return { jsonrpc: "2.0", id, error: toFailure(error) };
  }
}

export async function startServer(
  token: string,
  createHandlers: (
    send: (event: EngineEvent) => void,
    files: FileShare,
  ) => MethodHandlers,
): Promise<EngineServer> {
  if (token === "") throw new Error("a token is required");
  const files = new FileShare();
  const web = createServer((request, response) => {
    void files.answer(request, response).catch(() => response.destroy());
  });
  const server = new WebSocketServer({
    server: web,
    verifyClient: ({
      req,
    }: {
      req: { headers: NodeJS.Dict<string | string[]> };
    }) =>
      sameToken(token, tokenIn(String(req.headers["sec-websocket-protocol"]))),
    handleProtocols: () => subprotocol,
  });
  const send = (event: EngineEvent) => {
    const message: RpcNotification = {
      jsonrpc: "2.0",
      method: "event",
      params: event,
    };
    for (const client of server.clients) client.send(JSON.stringify(message));
  };
  const handlers = createHandlers(send, files);
  server.on("connection", (socket) => {
    socket.on("message", async (data) => {
      socket.send(JSON.stringify(await answer(handlers, String(data))));
    });
  });
  web.listen(0, host);
  await once(web, "listening");
  return {
    port: (web.address() as AddressInfo).port,
    close: async () => {
      for (const client of server.clients) client.terminate();
      server.close();
      web.close();
      web.closeAllConnections();
      await once(web, "close");
    },
  };
}
