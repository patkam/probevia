import type { EngineEvent } from "./events.js";
import type { Problem } from "./project.js";

export type RequestId = number;

export interface RpcRequest {
  jsonrpc: "2.0";
  id: RequestId;
  method: string;
  params?: unknown;
}

export type FailureReason =
  | "problems"
  | "busy"
  | "noTests"
  | "projectExists"
  | "fileChanged"
  | "poolShort"
  | "invalidRequest"
  | "disconnected"
  | "internal";

export interface RpcFailure {
  code: number;
  message: string;
  data: { reason: FailureReason; problems: Problem[] };
}

export type RpcResponse =
  | { jsonrpc: "2.0"; id: RequestId | null; result: unknown }
  | { jsonrpc: "2.0"; id: RequestId | null; error: RpcFailure };

export interface RpcNotification {
  jsonrpc: "2.0";
  method: "event";
  params: EngineEvent;
}

export const failureCodes: Readonly<Record<FailureReason, number>> = {
  internal: -32603,
  invalidRequest: -32600,
  problems: -32000,
  busy: -32001,
  noTests: -32002,
  projectExists: -32003,
  disconnected: -32004,
  fileChanged: -32005,
  poolShort: -32006,
};

export class EngineError extends Error {
  readonly reason: FailureReason;
  readonly problems: readonly Problem[];

  constructor(
    reason: FailureReason,
    message: string,
    problems: readonly Problem[] = [],
  ) {
    super(message);
    this.name = "EngineError";
    this.reason = reason;
    this.problems = problems;
  }
}
