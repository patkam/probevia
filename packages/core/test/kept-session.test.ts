import { EventEmitter } from "node:events";
import type { Settings, Step } from "@probevia/schema";
import { expect, it } from "vitest";
import {
  type Driver,
  prepareRun,
  type RunEvents,
  run,
  type SessionState,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const login = (rest = "", check = "  - expect: { text: hello }\n") =>
  `name: เข้าสู่ระบบ\n${rest}params: { user: qa }\nsteps:\n  - goto: /login\n  - click: { text: "\${user}" }\n${check}`;
const kept = "keepSession: true\n";
const using = (user = "qa") =>
  `name: t\nsteps:\n  - use: login\n    with: { user: ${user} }\n  - goto: /next\n`;

interface Site {
  valid: Set<SessionState>;
  logins: number;
  failAt?: string;
}

function driverOf(site: Site): Driver {
  return {
    open: async ({ state }) => {
      if (state === "broken") throw new Error("cannot restore");
      let current = state;
      return {
        execute: async (step: Step) => {
          if ("click" in step) {
            site.logins += 1;
            current = `session ${site.logins}`;
            site.valid.add(current);
          }
          if ("goto" in step && step.goto === site.failAt) {
            throw new Error("no");
          }
          if ("expect" in step || ("goto" in step && step.goto === "/next")) {
            if (!site.valid.has(current)) throw new Error("logged out");
          }
        },
        screenshot: async () => Buffer.from("png"),
        saveState: async () => current,
        close: async () => {},
      };
    },
  };
}

async function runShop(
  files: Record<string, string>,
  {
    site = { valid: new Set(), logins: 0 },
    settings = {},
    afterTest = () => {},
  }: {
    site?: Site;
    settings?: Settings;
    afterTest?: (site: Site) => void;
  } = {},
) {
  const cwd = await project({
    "probevia.config.yaml":
      "version: 1\nname: s\ntargets: { web: { baseUrl: https://a.example } }\n",
    ...files,
  });
  const events: RunEvents = new EventEmitter();
  const expired: string[] = [];
  events.on("testEnd", () => afterTest(site));
  events.on("sessionExpired", ({ file }) => expired.push(file));
  const prepared = await prepareRun({ cwd, overrides: settings });
  const result = await run(prepared, driverOf(site), { events });
  return {
    result,
    logins: site.logins,
    expired: expired.length,
    states: result.tests.map(({ session }) => session?.state),
  };
}

const three = {
  "tests/a.probe.yaml": using(),
  "tests/b.probe.yaml": using(),
  "tests/c.probe.yaml": using(),
};

it("logs in once, and later tests only check the session", async () => {
  const { result, logins, states } = await runShop({
    "flows/login.flow.yaml": login(kept),
    ...three,
  });
  expect(result.status).toBe("passed");
  expect(logins).toBe(1);
  expect(states).toEqual(["created", "reused", "reused"]);
  expect(result.tests[1]?.session?.flow).toBe("login");
  expect(
    result.tests[1]?.steps.map(({ status, reusedSession }) => [
      status,
      reusedSession,
    ]),
  ).toEqual([
    ["skipped", true],
    ["skipped", true],
    ["passed", undefined],
    ["passed", undefined],
  ]);
});

it("can be chosen or turned off in the settings", async () => {
  const plain = { "flows/login.flow.yaml": login(), ...three };
  expect((await runShop(plain)).logins).toBe(3);
  const chosen = await runShop(plain, { settings: { keepSession: ["login"] } });
  expect(chosen.logins).toBe(1);
  const off = await runShop(
    { "flows/login.flow.yaml": login(kept), ...three },
    { settings: { keepSession: false } },
  );
  expect(off.logins).toBe(3);
  expect(off.states).toEqual([undefined, undefined, undefined]);
  const cwd = await project(plain);
  const [unknown] = await failure(() =>
    prepareRun({ cwd, overrides: { keepSession: ["logn"] } }),
  );
  expect(unknown?.message).toBe(
    'keepSession: ไม่มี reusable steps "logn" หมายถึง "login" ใช่ไหม',
  );
});

it("keeps users apart, and needs the flow to come first", async () => {
  const { logins, states } = await runShop({
    "flows/login.flow.yaml": login(kept),
    "tests/a.probe.yaml": using("qa"),
    "tests/b.probe.yaml": using("admin"),
    "tests/c.probe.yaml": "name: t\nsteps:\n  - goto: /\n  - use: login\n",
    "tests/d.probe.yaml": using("admin"),
  });
  expect(logins).toBe(3);
  expect(states).toEqual(["created", "created", undefined, "reused"]);
});

it("logs in again once when the check at the end of the flow fails", async () => {
  const { result, logins, states, expired } = await runShop(
    { "flows/login.flow.yaml": login(kept), ...three },
    {
      afterTest: (site) => {
        if (site.logins === 1) site.valid.clear();
      },
    },
  );
  expect(result.status).toBe("passed");
  expect(logins).toBe(2);
  expect(expired).toBe(1);
  expect(states).toEqual(["created", "renewed", "reused"]);
  expect(result.tests[1]?.steps).toHaveLength(4);
});

it("runs the test again when a flow without a check has expired", async () => {
  const { result, logins, states } = await runShop(
    { "flows/login.flow.yaml": login(kept, ""), ...three },
    {
      afterTest: (site) => {
        if (site.logins === 1) site.valid.clear();
      },
    },
  );
  expect(result.status).toBe("passed");
  expect(logins).toBe(2);
  expect(states).toEqual(["created", "renewed", "reused"]);
  expect(result.tests[1]?.steps.map(({ status }) => status)).toEqual([
    "passed",
    "passed",
    "passed",
  ]);
});

it("does not repeat a failure when the session was checked", async () => {
  const site: Site = { valid: new Set(), logins: 0, failAt: "/next" };
  const { result, logins, expired } = await runShop(
    { "flows/login.flow.yaml": login(kept), ...three },
    { site },
  );
  expect(result.status).toBe("failed");
  expect([logins, expired]).toEqual([1, 0]);
});

it("logs in when a session cannot be restored or saved", async () => {
  const files = { "flows/login.flow.yaml": login(kept), ...three };
  const cwd = await project({
    "probevia.config.yaml":
      "version: 1\nname: s\ntargets: { web: { baseUrl: https://a.example } }\n",
    ...files,
  });
  const site: Site = { valid: new Set(), logins: 0 };
  const inner = driverOf(site);
  const withSave = (saveState: () => Promise<SessionState>): Driver => ({
    open: async (options) => ({ ...(await inner.open(options)), saveState }),
  });
  const broken = await run(
    await prepareRun({ cwd }),
    withSave(async () => "broken"),
  );
  expect(broken.status).toBe("passed");
  expect(broken.tests.map(({ session }) => session?.state)).toEqual([
    "created",
    "renewed",
    "renewed",
  ]);
  const unsaved = await run(
    await prepareRun({ cwd }),
    withSave(async () => {
      throw new Error("closed");
    }),
  );
  expect(unsaved.status).toBe("passed");
  expect(unsaved.tests[1]).not.toHaveProperty("session");
  expect(site.logins).toBe(6);
});
