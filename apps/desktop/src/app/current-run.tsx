import type {
  EngineEvent,
  EventOf,
  FinishedStep,
  PlannedStep,
  RunningTest,
} from "@probevia/protocol";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useReducer,
} from "react";
import { useEngine } from "./engine.js";

export interface LiveStep extends PlannedStep {
  result?: FinishedStep;
}

export interface LiveTest extends Omit<RunningTest, "steps"> {
  status: "waiting" | "running" | "passed" | "failed" | "stopped";
  attempt: number;
  planned: PlannedStep[];
  results: FinishedStep[];
  finished?: EventOf<"testFinished">;
}

export interface LiveRun {
  id: string;
  path: string;
  environment?: string;
  status: "running" | "passed" | "failed" | "stopped" | "broken";
  picture?: { test: number; png: string };
  tests: LiveTest[];
  warnings: EventOf<"runWarning">["message"][];
  broken?: EventOf<"runBroken">["message"];
  finished?: EventOf<"runFinished">;
}

const phases = ["beforeEach", "steps", "afterEach"] as const;

export function stepsOf({ planned, results }: LiveTest): LiveStep[] {
  return phases.flatMap((phase) => {
    const plan = planned.filter((step) => step.phase === phase);
    const done = results.filter((result) => result.phase === phase);
    return Array.from(
      { length: Math.max(plan.length, done.length) },
      (_, index): LiveStep => {
        const result = done[index];
        return result
          ? { phase, step: result.step, result }
          : (plan[index] as PlannedStep);
      },
    );
  });
}

export const isFinishing = ({ status, tests }: LiveRun) =>
  status === "running" &&
  tests.length > 0 &&
  tests.every(
    (test) =>
      test.finished ||
      (test.planned.length > 0 && stepsOf(test).every(({ result }) => result)),
  );

function started(event: EventOf<"runStarted">): LiveRun {
  const { runId, path, environment, tests } = event;
  return {
    id: runId,
    path,
    ...(environment === undefined ? {} : { environment }),
    status: "running",
    warnings: [],
    tests: tests.map(({ steps, ...test }) => ({
      ...test,
      status: "waiting",
      attempt: 1,
      planned: steps,
      results: [],
    })),
  };
}

export function followRun(
  run: LiveRun | undefined,
  event: EngineEvent,
): LiveRun | undefined {
  if (event.type === "runStarted") return started(event);
  if (!run || !("runId" in event) || event.runId !== run.id) return run;
  const changeTest = (change: (test: LiveTest) => LiveTest): LiveRun => ({
    ...run,
    tests: run.tests.map((test, index) =>
      "test" in event && index === event.test ? change(test) : test,
    ),
  });
  switch (event.type) {
    case "testStarted":
      return changeTest((test) => ({ ...test, status: "running" }));
    case "testRestarted":
      return changeTest((test) => ({
        ...test,
        attempt: event.attempt,
        results: [],
      }));
    case "stepFinished":
      return changeTest((test) => ({
        ...test,
        results: [...test.results, event.result],
      }));
    case "testFinished":
      return changeTest((test) => ({
        ...test,
        status: event.stopped ? "stopped" : event.status,
        finished: event,
      }));
    case "runPreview":
      return { ...run, picture: { test: event.test, png: event.png } };
    case "runWarning":
      return { ...run, warnings: [...run.warnings, event.message] };
    case "runFinished":
      return {
        ...run,
        status: event.stopped ? "stopped" : event.status,
        finished: event,
      };
    case "runBroken":
      return { ...run, status: "broken", broken: event.message };
  }
}

function reduce(
  run: LiveRun | undefined,
  event: EngineEvent | { type: "engineLost" },
): LiveRun | undefined {
  if (event.type !== "engineLost") return followRun(run, event);
  return run?.status === "running" ? { ...run, status: "broken" } : run;
}

const RunContext = createContext<LiveRun | undefined>(undefined);

export function CurrentRunProvider({ children }: { children: ReactNode }) {
  const { status, onEvent } = useEngine();
  const queries = useQueryClient();
  const [run, send] = useReducer(reduce, undefined);
  useEffect(
    () =>
      onEvent((event) => {
        send(event);
        if (event.type === "runFinished") void queries.invalidateQueries();
      }),
    [onEvent, queries],
  );
  useEffect(() => {
    if (status.phase !== "ready") send({ type: "engineLost" });
  }, [status.phase]);
  return <RunContext value={run}>{children}</RunContext>;
}

export function useCurrentRun(): LiveRun | undefined {
  return useContext(RunContext);
}
