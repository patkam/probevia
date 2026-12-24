import {
  type Diagnostic,
  FileChangedError,
  PoolShortageError,
  ProbeviaError,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import {
  EngineError,
  failureCodes,
  type Problem,
  type RpcFailure,
} from "@probevia/protocol";
import { ZodError } from "zod";

export function toProblem(diagnostic: Diagnostic): Problem {
  const { message, file, line, column } = diagnostic;
  return {
    message: toEngineMessage(message),
    ...(file === undefined ? {} : { file }),
    ...(line === undefined ? {} : { line }),
    ...(column === undefined ? {} : { column }),
  };
}

function toEngineError(error: unknown): EngineError {
  if (error instanceof EngineError) return error;
  if (error instanceof ProbeviaError) {
    const problems = error.diagnostics.map(toProblem);
    const reason =
      error instanceof PoolShortageError ? "poolShort" : "problems";
    return new EngineError(reason, error.message, problems);
  }
  if (error instanceof FileChangedError) {
    return new EngineError("fileChanged", error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  const invalid = error instanceof ZodError || error instanceof SyntaxError;
  return new EngineError(invalid ? "invalidRequest" : "internal", message);
}

export function toFailure(error: unknown): RpcFailure {
  const { reason, message, problems } = toEngineError(error);
  return {
    code: failureCodes[reason],
    message,
    data: { reason, problems: [...problems] },
  };
}
