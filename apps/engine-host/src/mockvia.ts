import { join } from "node:path";
import {
  configFileName,
  type EnvironmentVariables,
  loadProject,
  MockviaClient,
  type MockviaRoute,
  patternOf,
} from "@probevia/core";
import { toEngineMessage } from "@probevia/messages";
import type { MockSummary, MockviaStatus, ParamsOf } from "@probevia/protocol";

function toMock({
  id,
  method,
  url,
  responses,
  matchers = [],
  default: defaultResponse,
}: MockviaRoute): MockSummary {
  return {
    id,
    method,
    url: typeof url === "string" ? url : url.regex,
    responses: Object.entries(responses).map(([name, { status }]) => ({
      id: name,
      ...(status === undefined ? {} : { status }),
    })),
    matchers: matchers.map(({ id: matcher, response }) => ({
      id: matcher,
      ...(response === undefined ? {} : { response }),
    })),
    ...(defaultResponse === undefined ? {} : { defaultResponse }),
  };
}

export async function readMockvia(
  { path, environment }: ParamsOf<"mockvia.status">,
  processEnv: EnvironmentVariables,
): Promise<MockviaStatus> {
  const { config } = await loadProject({
    cwd: path,
    configPath: join(path, configFileName),
    processEnv,
    ...(environment === undefined ? {} : { envName: environment }),
  });
  if (!config.mockvia) return { state: "off" };
  const client = new MockviaClient(config.mockvia.url);
  const { url } = client;
  try {
    const [{ project }, { routes, presets }] = await Promise.all([
      client.health(),
      client.routes(),
    ]);
    const patterns = routes.flatMap((route) => patternOf(route.url) ?? []);
    return {
      state: "ready",
      url,
      project,
      mocks: routes.map(toMock),
      presets: presets.map(({ name }) => name),
      patterns: [...new Set(patterns)],
    };
  } catch (error) {
    const problem = toEngineMessage((error as Error).message);
    return { state: "unreachable", url, problem };
  }
}
