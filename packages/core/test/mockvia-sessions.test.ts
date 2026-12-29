import { afterEach, expect, it, vi } from "vitest";
import {
  type Driver,
  type InterceptedReply,
  LiveSession,
  loadProject,
  run,
} from "../src/index.js";
import { loginRoute } from "./fake-mockvia.js";
import { failure, project } from "./helpers.js";
import {
  browser,
  configOf,
  login,
  mockvia,
  open,
  pages,
  prepare,
  type RunSetup,
  right,
  runWith,
  send,
} from "./mocked-run.js";
import { teamServer, token } from "./team-server.js";

afterEach(() => {
  vi.restoreAllMocks();
});

const forced = (response: string) =>
  `  - mock: { route: post-login, response: ${response} }\n`;
const expected = (response: string) =>
  `  - expectMock: { route: post-login, response: ${response}, times: 1 }\n`;
const statusOf = (reply: InterceptedReply | undefined) =>
  reply?.action === "reply" ? reply.status : undefined;

const withToken = (setup: RunSetup): RunSetup => ({
  ...setup,
  config: `  token: \${env.MOCKVIA_TOKEN}\n${setup.config ?? ""}`,
  options: { processEnv: { MOCKVIA_TOKEN: token }, ...setup.options },
});

it("lets tests that force different responses run at the same time", async () => {
  const server = await mockvia({ sessions: true });
  let arrived = 0;
  const meet = async () => {
    arrived += 1;
    await expect.poll(() => arrived).toBe(4);
  };
  const wanted = ["ok-200", "unauthorized-401", "error-500", "down"];
  const results = await Promise.all(
    wanted.map(async (response) => {
      const statuses: (number | undefined)[] = [];
      const driver: Driver = {
        open: async ({ intercept }) => ({
          execute: async () => {
            await meet();
            statuses.push(
              statusOf(await send(intercept, login({ username: response }))),
            );
          },
          screenshot: async () => new Uint8Array(),
          close: async () => {},
        }),
      };
      const isPreset = response === "down";
      const prepared = await prepare({
        url: server.url,
        steps: `${isPreset ? "  - mock: { preset: down }\n" : forced(response)}${open}${expected(isPreset ? "error-500" : response)}`,
      });
      return { result: await run(prepared, driver), statuses };
    }),
  );
  expect(results.map(({ result }) => result.tests[0]?.error)).toEqual(
    wanted.map(() => undefined),
  );
  expect(results.map(({ statuses }) => statuses)).toEqual([
    [200],
    [401],
    [500],
    [500],
  ]);
  for (const { result } of results) {
    const used = result.mockvia?.coverage.mocks[0]?.overrides;
    expect(used).toMatchObject([{ count: 1 }]);
  }
  expect(new Set(server.ended).size).toBe(4);
  expect(server.sessions.size).toBe(0);
  expect(server.overrides.size).toBe(0);
  expect(server.calls).not.toContain("POST reset");
  expect(server.calls).not.toContain("POST coverage/start");
});

it("gives every test and every retry a new session", async () => {
  const server = await mockvia({ sessions: true });
  const files = { "tests/b.probe.yaml": `name: b\nsteps:\n${open}` };
  const { result } = await runWith(
    {
      url: server.url,
      steps: `${open}${expected("error-500")}`,
      files,
      options: { overrides: { retries: 1 } },
    },
    pages(login()),
  );
  expect(result.tests.map(({ status }) => status)).toEqual([
    "failed",
    "passed",
  ]);
  expect(new Set(server.ended).size).toBe(3);
  expect(result.mockvia?.coverage.mocks[0]?.wires).toMatchObject([
    { matcher: "right-password", count: 3 },
    { count: 0 },
  ]);
});

it("counts one response over several tests", async () => {
  const { url } = await mockvia({ sessions: true });
  const steps = `${forced("error-500")}${open}`;
  const { result } = await runWith(
    {
      url,
      steps,
      files: {
        "tests/b.probe.yaml": `name: b\nsteps:\n${steps}`,
        "tests/c.probe.yaml": `name: c\nsteps:\n${forced("ok-200")}${open}`,
      },
    },
    pages(login()),
  );
  expect(result.mockvia?.coverage.mocks[0]?.overrides).toEqual([
    { response: "error-500", status: 500, count: 2 },
    { response: "ok-200", status: 200, count: 1 },
  ]);
});

it.each([
  ["its state is kept", { config: "  resetState: false\n" }],
  ["no request is sent by Probevia", { config: "  intercept: []\n" }],
])("uses what every request shares when %s", async (_why, extra) => {
  const server = await mockvia({ sessions: true });
  const setup = { url: server.url, steps: forced("error-500"), ...extra };
  const config = extra.config.includes("intercept")
    ? configOf(server.url).replace(/ {2}intercept.*\n/, extra.config)
    : undefined;
  const { result, warnings } = await runWith({
    ...setup,
    ...(config
      ? { config: "", files: { "probevia.config.yaml": config } }
      : {}),
  });
  expect(result.tests[0]?.error).toBeUndefined();
  expect(server.ended).toEqual([]);
  expect(server.calls).toContain("POST reset");
  expect(server.calls).toContain("POST coverage/start");
  expect(warnings).toEqual([]);
});

it("sees requests of its own server, but not of other tests", async () => {
  const server = await mockvia({ sessions: true });
  const prepared = await prepare({
    url: server.url,
    steps: `${open}  - expectMock: { route: post-login, times: 1 }\n`,
  });
  const direct: Driver = {
    open: async () => ({
      execute: async () => {
        for (const session of ["", "other"]) {
          await fetch(`${server.url}/login`, {
            method: "POST",
            headers: { "x-mockvia-session": session },
            body: JSON.stringify(right),
          });
        }
      },
      screenshot: async () => new Uint8Array(),
      close: async () => {},
    }),
  };
  const result = await run(prepared, direct);
  expect(result.tests[0]?.error).toBeUndefined();
  expect(result.tests[0]?.mockvia?.requests).toHaveLength(1);
});

it("finds its own request in the log when Mockvia sends no header", async () => {
  const server = await mockvia({ sessions: true, matchHeader: false });
  const { test } = await runWith(
    { url: server.url, steps: `${forced("error-500")}${open}` },
    pages(login()),
  );
  expect(test?.mockvia?.requests).toMatchObject([
    { by: "override", response: "error-500" },
  ]);
});

it("says that responses set in Mockvia do not reach the tests", async () => {
  const server = await mockvia({ sessions: true });
  server.overrides.set("post-login", "error-500");
  const { replies, warnings } = await runWith(
    { url: server.url, steps: open },
    pages(login()),
  );
  expect(replies).toMatchObject([{ status: 200 }]);
  expect(warnings).toEqual([
    expect.stringMatching(/post-login → error-500 แต่ test ไม่ได้ response นี้/),
  ]);
  await fetch(`${server.url}/__mockvia/preset`, {
    method: "PUT",
    body: '{"name":"down"}',
  });
  const preset = await runWith({ url: server.url, steps: open });
  expect(preset.warnings[0]).toContain("preset down แต่");
});

it("passes when only the counting fails", async () => {
  const server = await mockvia({ sessions: true });
  server.refuse("coverage");
  const { result, warnings } = await runWith({
    url: server.url,
    steps: open,
  });
  expect(result.status).toBe("passed");
  expect(warnings).toEqual([expect.stringContaining("อ่าน coverage")]);
});

it("uses a deployed Mockvia with a token that is never shown", async () => {
  const server = await teamServer();
  server.overrides.set("post-login", "unauthorized-401");
  const outcome = await runWith(
    withToken({
      url: `${server.url}/`,
      steps: `${forced("error-500")}${open}${expected("error-500")}`,
    }),
    pages(login()),
  );
  expect(outcome.test?.error).toBeUndefined();
  expect(outcome.replies).toMatchObject([{ status: 500 }]);
  expect(outcome.warnings).toEqual([]);
  expect(server.overrides.get("post-login")).toBe("unauthorized-401");
  expect(server.calls).not.toContain("POST coverage/start");
  expect(server.sessions.size).toBe(0);
  expect(JSON.stringify(outcome)).not.toContain(token);
});

it("keeps the state of a run in one session on a deployed Mockvia", async () => {
  const server = await teamServer();
  const second = `name: b\nsteps:\n${open}${expected("ok-200")}`;
  const { result } = await runWith(
    withToken({
      url: server.url,
      steps: `${forced("error-500")}${open}`,
      config: "  resetState: false\n",
      files: { "tests/b.probe.yaml": second },
    }),
    pages(login()),
  );
  expect(result.tests.map(({ error }) => error)).toEqual([
    undefined,
    undefined,
  ]);
  expect(server.ended).toHaveLength(1);
  expect(server.calls).toContain("POST reset");
  expect(server.calls).not.toContain("POST state/reset {}");
  expect(result.mockvia?.coverage.mocks[0]).toMatchObject({
    wires: [{ count: 1 }, { count: 0 }],
    overrides: [{ response: "error-500", count: 1 }],
  });
});

it.each([
  ["wrong", "wrong-token-0123456789", "ไม่ถูกต้อง"],
  [
    "missing",
    undefined,
    "ต้องใช้ token ให้ใส่ในหน้าตั้งค่าของแอป Probevia หรือตั้ง MOCKVIA_TOKEN",
  ],
])("explains a %s token without showing it", async (_name, given, text) => {
  const { url } = await teamServer();
  const { test, replies } = await runWith(
    withToken({
      url,
      steps: open,
      options: { processEnv: given ? { MOCKVIA_TOKEN: given } : {} },
    }),
    pages(login()),
  );
  expect(test?.error).toContain(text);
  expect(test?.error).toContain(url);
  if (given) expect(test?.error).not.toContain(given);
  expect(replies).toEqual([]);
});

it("does not use a deployed Mockvia where tests could disturb each other", async () => {
  const { url } = await teamServer({ sessions: false });
  const { test } = await runWith(withToken({ url, steps: open }));
  expect(test?.error).toContain("รุ่นเก่าที่ไม่มี session");
});

it("explains a deployed Mockvia whose mocks cannot be reached", async () => {
  const server = await teamServer();
  server.refuse("health", 200, '{"url":"http://127.0.0.1:4000"}');
  const local = await runWith(withToken({ url: server.url, steps: open }));
  expect(local.test?.error).toContain("--public-url");

  server.refuse("health", 200, '{"url":"http://mock.team:1"}');
  const closed = await runWith(
    withToken({ url: server.url, steps: open }),
    pages(login()),
  );
  expect(closed.replies).toEqual([{ action: "abort" }]);
  expect(closed.test?.error).toContain(
    "ต่อ mock server ของ Mockvia ที่ http://mock.team:1 ไม่ได้",
  );
  const gone = await runWith({ url: "http://mock.team:1", steps: open });
  expect(gone.test?.error).toContain("เครื่องนี้เข้า network ของ server ได้");
});

it("explains mocks that need a token of their own", async () => {
  const { url } = await mockvia({
    sessions: true,
    routes: [
      {
        ...loginRoute,
        responses: {
          ...loginRoute.responses,
          "ok-200": {
            status: 401,
            headers: [["x-mockvia-match", "unauthorized"]],
          },
        },
      },
    ],
    matchHeader: false,
  });
  const { test } = await runWith({ url, steps: open }, pages(login()));
  expect(test?.error).toContain("--mock-token");
});

const liveOn = async (url: string, mockviaSession?: string) => {
  const cwd = await project({
    "probevia.config.yaml": configOf(url, "  token: ${env.MOCKVIA_TOKEN}\n"),
    ".env": `MOCKVIA_TOKEN=${token}\n`,
  });
  const { driver, replies } = browser(pages(login()));
  const session = await LiveSession.open({
    project: await loadProject({ cwd }),
    driver,
    ...(mockviaSession === undefined ? {} : { mockviaSession }),
    saveScreenshot: async () => {},
  });
  return { session, replies };
};

it("tries steps on a deployed Mockvia in a session of its own", async () => {
  const server = await teamServer();
  const { session, replies } = await liveOn(server.url);
  await session.perform({ mock: { preset: "down" } });
  await session.perform({ goto: "/" });
  expect(replies).toMatchObject([{ status: 500 }]);
  expect(server.overrides.size).toBe(0);
  await session.close();
  expect(server.sessions.size).toBe(0);

  const shared = await liveOn(server.url, "ai");
  await shared.session.perform({ goto: "/" });
  await shared.session.close();
  expect([...server.sessions.keys()]).toEqual(["ai"]);
});

const settingsOf = async (
  text: string,
  options: Partial<Parameters<typeof loadProject>[0]> = {},
) => {
  const cwd = await project({
    "probevia.config.yaml": `version: 1\nname: x\n${text}`,
  });
  return loadProject({ cwd, ...options });
};
const remote = "mockvia: { url: 'https://mock.team', token: '${env.TEAM}' }\n";

it("reads the token from the environment, then from the app", async () => {
  const asked: string[] = [];
  const mockviaTokens = (url: string) => {
    asked.push(url);
    return "from-the-app";
  };
  const fromEnv = await settingsOf(remote, {
    mockviaTokens,
    processEnv: { TEAM: ` ${token}\n` },
  });
  expect(fromEnv.config.mockvia).toMatchObject({ token, tokenName: "TEAM" });
  expect(fromEnv.secrets.mask(`Bearer ${token}`)).not.toContain(token);
  expect(asked).toEqual([]);
  const fromApp = await settingsOf(remote, {
    mockviaTokens,
    processEnv: { TEAM: "" },
  });
  expect(fromApp.config.mockvia?.token).toBe("from-the-app");
  expect(asked).toEqual(["https://mock.team"]);
  const none = await settingsOf(remote);
  expect(none.config.mockvia).not.toHaveProperty("token");
});

it("refuses a token that is written in the file or cannot be sent", async () => {
  const written = await failure(() =>
    settingsOf(remote.replace("${env.TEAM}", token)),
  );
  expect(written).toMatchObject([
    { line: 3, message: expect.stringContaining("${env.MOCKVIA_TOKEN}") },
  ]);
  expect(JSON.stringify(written)).not.toContain(token);
  const unsendable = await failure(() =>
    settingsOf(remote, { processEnv: { TEAM: "โทเคนไทย" } }),
  );
  expect(unsendable).toMatchObject([
    { line: 3, message: expect.stringContaining("คัดลอกมาใหม่") },
  ]);
  expect(JSON.stringify(unsendable)).not.toContain("โทเคนไทย");
});

it("sends requests below the path of a deployed mock server", async () => {
  const server = await teamServer();
  server.refuse("health", 200, JSON.stringify({ url: `${server.url}/shop/` }));
  await runWith(withToken({ url: server.url, steps: open }), pages(login()));
  expect(server.log.at(-1)?.url).toBe("/shop/login");
});
