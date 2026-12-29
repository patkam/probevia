import type { Step, StepActions } from "@probevia/schema";
import type { MockviaRoute, MockviaRoutes } from "./mockvia-client.js";
import { didYouMean } from "./suggest.js";

type Expected = StepActions["expectMock"];

function unknown(what: string, name: string, known: readonly string[]): string {
  const listed = known.length > 0 ? known.join(", ") : "ยังไม่มี";
  return `ไม่มี ${what} "${name}" ใน Mockvia${didYouMean(name, known)} ที่มีคือ ${listed}`;
}

function problemWithRoute(
  {
    route,
    response,
    matcher,
  }: Pick<Expected, "route" | "response"> & Pick<Expected, "matcher">,
  { routes }: MockviaRoutes,
): string | undefined {
  const found = routes.find(({ id }) => id === route);
  if (!found) {
    const known = routes.map(({ id }) => id);
    return unknown("mock", route, known);
  }
  const responses = Object.keys(found.responses);
  if (response !== undefined && !responses.includes(response)) {
    return unknown(`response ของ mock ${route} ชื่อ`, response, responses);
  }
  const matchers = matcherNames(found);
  if (matcher !== undefined && !matchers.includes(matcher)) {
    return unknown(`matcher ของ mock ${route} ชื่อ`, matcher, matchers);
  }
  return undefined;
}

function matcherNames({ matchers = [] }: MockviaRoute): string[] {
  return matchers.map(({ id }) => id);
}

export function mockProblem(
  step: Step,
  known: MockviaRoutes,
): string | undefined {
  if ("expectMock" in step) return problemWithRoute(step.expectMock, known);
  if (!("mock" in step)) return undefined;
  if ("route" in step.mock) return problemWithRoute(step.mock, known);
  const names = known.presets.map(({ name }) => name);
  return names.includes(step.mock.preset)
    ? undefined
    : unknown("preset", step.mock.preset, names);
}
