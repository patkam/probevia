import type { EngineEvent } from "./events.js";
import type { Method, MethodResults, ParamsOf } from "./methods.js";
import {
  EngineError,
  type RpcNotification,
  type RpcRequest,
  type RpcResponse,
} from "./rpc.js";

export interface EngineSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(
    type: "open" | "close",
    listener: () => void,
    options?: { once?: boolean },
  ): void;
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
}

interface Waiting {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

const socketOpen = 1;

const disconnected = () =>
  new EngineError("disconnected", "engine is not connected");

export class EngineClient {
  readonly #socket: EngineSocket;
  readonly #waiting = new Map<number, Waiting>();
  readonly #listeners = new Set<(event: EngineEvent) => void>();
  #lastId = 0;

  private constructor(socket: EngineSocket) {
    this.#socket = socket;
    socket.addEventListener("message", ({ data }) => {
      this.#receive(JSON.parse(String(data)));
    });
    socket.addEventListener("close", () => {
      for (const { reject } of this.#waiting.values()) reject(disconnected());
      this.#waiting.clear();
    });
  }

  static connect(socket: EngineSocket): Promise<EngineClient> {
    const client = new EngineClient(socket);
    return new Promise((resolve, reject) => {
      socket.addEventListener("open", () => resolve(client), { once: true });
      socket.addEventListener("close", () => reject(disconnected()), {
        once: true,
      });
    });
  }

  call<Name extends Method>(
    method: Name,
    params: ParamsOf<Name>,
  ): Promise<MethodResults[Name]> {
    if (this.#socket.readyState !== socketOpen) {
      return Promise.reject(disconnected());
    }
    this.#lastId += 1;
    const id = this.#lastId;
    const request: RpcRequest = { jsonrpc: "2.0", id, method, params };
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, {
        resolve: (value) => resolve(value as MethodResults[Name]),
        reject,
      });
      this.#socket.send(JSON.stringify(request));
    });
  }

  onEvent(listener: (event: EngineEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  onClose(listener: () => void): void {
    this.#socket.addEventListener("close", listener);
  }

  close(): void {
    this.#socket.close();
  }

  #receive(message: RpcResponse | RpcNotification): void {
    if ("method" in message) {
      for (const listener of this.#listeners) listener(message.params);
      return;
    }
    const id = message.id ?? 0;
    const waiting = this.#waiting.get(id);
    if (!waiting) return;
    this.#waiting.delete(id);
    if ("error" in message) {
      const { data, message: text } = message.error;
      waiting.reject(new EngineError(data.reason, text, data.problems));
    } else waiting.resolve(message.result);
  }
}
