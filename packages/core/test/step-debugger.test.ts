import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { type ElementKind, elementKinds, type Step } from "@probevia/schema";
import { expect, it, vi } from "vitest";
import {
  type DebugState,
  type Driver,
  debugTest,
  type PickedElement,
  type PickedForStep,
  prepareRun,
  StepDebugger,
  type StepDebuggerOptions,
  type WatchOptions,
} from "../src/index.js";
import { project } from "./helpers.js";

const labels = Object.fromEntries(
  elementKinds.map((kind) => [kind, kind]),
) as Record<ElementKind, string>;

const web = "https://a.example";
const config = `version: 1\nname: shop\ntargets: { web: { baseUrl: "${web}" } }\n`;

const flow = `name: login
params: { user: }
steps:
  - type: { into: { label: User }, text: "\${user}" }
  - click: { text: Login }
`;

const button: PickedElement = {
  kind: "button",
  name: "Save very-secret",
  locators: [{ role: "button", name: "Save" }],
  text: "Save",
  visible: true,
  enabled: true,
};

async function debugging(
  test: string,
  {
    execute = async () => {},
    row,
    ...options
  }: Partial<StepDebuggerOptions> & {
    execute?: (step: Step) => Promise<void>;
    row?: number;
  } = {},
) {
  const cwd = await project({
    "probevia.config.yaml": config,
    "tests/a.probe.yaml": test,
    "flows/login.flow.yaml": flow,
    "data/users.csv": "user\nann\nbee\n",
    ".env": "QA_PASSWORD=very-secret",
  });
  const prepared = await prepareRun({ cwd });
  const watched: WatchOptions[] = [];
  const executed: Step[] = [];
  const setMode = vi.fn(async () => {});
  const tryLocator = vi.fn(async () => ({
    count: 2,
    better: [{ css: "main > button" }],
  }));
  const close = vi.fn(async () => {});
  const driver: Driver = {
    open: vi.fn(),
    watch: async (given) => {
      watched.push(given);
      return {
        execute: async (step) => {
          executed.push(step);
          await execute(step);
        },
        screenshot: async () => new Uint8Array(),
        setMode,
        tryLocator,
        close,
      };
    },
  };
  const states: DebugState[] = [];
  const picked: (PickedForStep | undefined)[] = [];
  const pointed = vi.fn();
  const debug = new StepDebugger({
    project: prepared.project,
    test: prepared.tests[(row ?? 1) - 1] as StepDebuggerOptions["test"],
    labels,
    events: {
      changed: (state) => states.push(state),
      pointed,
      picked: (element) => picked.push(element),
    },
    ...options,
  });
  const ended = debugTest(prepared, driver, debug);
  const reach = async (status: DebugState["status"], index?: number) => {
    await vi.waitFor(() => {
      expect(debug.state.status).toBe(status);
      if (index !== undefined) expect(debug.state.next?.index).toBe(index);
    });
    return debug.state;
  };
  return {
    cwd,
    prepared,
    driver,
    debug,
    ended,
    reach,
    executed,
    states,
    watched,
    picked,
    pointed,
    setMode,
    tryLocator,
    close,
  };
}

const three = `name: a
beforeEach:
  - goto: /
steps:
  - goto: /one
  - goto: /two
  - goto: /three
afterEach:
  - goto: /out
`;

it("waits before every step with the browser open", async () => {
  const { cwd, debug, driver, ended, reach, executed, watched, close } =
    await debugging(three);
  const places = [
    ["beforeEach", 0],
    ["steps", 0],
    ["steps", 1],
    ["steps", 2],
    ["afterEach", 0],
  ] as const;
  for (const [count, [phase, index]] of places.entries()) {
    await vi.waitFor(() =>
      expect(debug.state).toMatchObject({
        status: "paused",
        next: { phase, index },
      }),
    );
    expect(executed).toHaveLength(count);
    await debug.resume("nextStep", []);
  }
  const { passed, next } = await reach("done");
  expect(passed).toHaveLength(5);
  expect(next).toBeUndefined();
  expect(driver.open).not.toHaveBeenCalled();
  expect(watched[0]).toMatchObject({
    headed: true,
    recording: { video: false, network: false },
  });
  expect(close).not.toHaveBeenCalled();
  debug.stop();
  expect(await ended).toEqual({});
  expect(close).toHaveBeenCalledOnce();
  expect(debug.state.status).toBe("closed");
  const kept = await readdir(join(cwd, "probevia-results"));
  expect(kept.filter((name) => !name.startsWith("history"))).toEqual([]);
});

it("goes on to the next breakpoint, which can change on the way", async () => {
  const { debug, reach, ended, executed } = await debugging(three, {
    breakpoints: [{ phase: "steps", index: 1 }],
  });
  await reach("paused", 0);
  await debug.resume("breakpoint", []);
  await reach("paused", 1);
  expect(executed).toHaveLength(2);
  debug.setBreakpoints([{ phase: "afterEach", index: 0 }]);
  await debug.resume("breakpoint", []);
  await vi.waitFor(() =>
    expect(debug.state).toMatchObject({
      status: "paused",
      next: { phase: "afterEach" },
    }),
  );
  await debug.resume("breakpoint", []);
  await reach("done");
  debug.stop();
  await ended;
});

it("uses a step that was changed, turned off or turned on while waiting", async () => {
  const { debug, reach, ended, executed } = await debugging(
    `name: a
data: data/users.csv
steps:
  - goto: /one
  - goto: /two
  - { goto: /three, enabled: false }
  - goto: /four
`,
    { row: 2 },
  );
  await reach("paused", 0);
  const changes = [
    { phase: "steps", index: 0, step: { goto: "/${user}" } },
    { phase: "steps", index: 1, step: { goto: "/two", enabled: false } },
    { phase: "steps", index: 2, step: { goto: "/three" } },
  ] as const;
  await expect(
    debug.resume("nextStep", [
      { phase: "steps", index: 0, step: { goto: "/${nobody}" } },
    ]),
  ).rejects.toThrow();
  await expect(
    debug.resume("nextStep", [
      { phase: "afterEach", index: 0, step: { goto: "/" } },
    ]),
  ).resolves.toBeUndefined();
  await reach("paused", 1);
  expect(executed).toEqual([{ goto: "/one" }]);
  await debug.resume("nextStep", changes);
  await reach("paused", 2);
  await debug.resume("nextStep", changes);
  await reach("paused", 3);
  expect(executed.slice(1)).toEqual([{ goto: "/three" }]);
  await debug.resume("nextStep", [
    { phase: "steps", index: 3, step: { goto: "/${user}" } },
  ]);
  const { passed } = await reach("done");
  expect(executed.at(-1)).toEqual({ goto: "/bee" });
  expect(passed.map(({ index }) => index)).toEqual([0, 2, 3]);
  debug.stop();
  await ended;
});

it("stays at a step that failed, so that it can be corrected", async () => {
  const { debug, reach, ended, executed } = await debugging(
    "name: a\nsteps:\n  - click: { text: Sav }\n  - goto: /out\n",
    {
      execute: async (step) => {
        if (JSON.stringify(step).includes('"Sav"')) {
          throw new Error("no very-secret");
        }
      },
    },
  );
  await reach("paused", 0);
  await debug.resume("breakpoint", []);
  await vi.waitFor(() => expect(debug.state.next?.error).toBe("no ••••"));
  expect(debug.state.status).toBe("paused");
  await debug.resume("nextStep", [
    { phase: "steps", index: 0, step: { click: { text: "Save" } } },
  ]);
  const { next, passed } = await reach("paused", 1);
  expect(next?.error).toBeUndefined();
  expect(passed).toEqual([{ phase: "steps", index: 0 }]);
  expect(executed).toHaveLength(2);
  debug.stop();
  expect(await ended).toEqual({});
});

it("goes into reusable steps, but stops once at their breakpoint", async () => {
  const { debug, reach, ended, executed } = await debugging(
    "name: a\nsteps:\n  - goto: /\n  - { use: login, with: { user: ann } }\n  - goto: /out\n",
    { breakpoints: [1, 2].map((index) => ({ phase: "steps", index })) },
  );
  await reach("paused", 0);
  await debug.resume("breakpoint", []);
  const { next } = await reach("paused", 1);
  expect(next).toMatchObject({ isFirst: true, calls: [{ flow: "login" }] });
  await debug.resume("nextStep", [
    { phase: "steps", index: 1, step: { use: "login", with: { user: "bee" } } },
  ]);
  await vi.waitFor(() => expect(debug.state.next?.isFirst).toBe(false));
  expect(executed.at(-1)).toMatchObject({ type: { text: "bee" } });
  await debug.resume("breakpoint", []);
  await reach("paused", 2);
  debug.stop();
  await ended;
  expect(executed).toHaveLength(3);
});

it("points at elements on the page while it waits", async () => {
  const { debug, reach, ended, watched, picked, pointed, setMode, tryLocator } =
    await debugging(
      "name: a\nvariables: { word: Save }\nsteps:\n  - goto: /\n",
    );
  await reach("paused");
  await debug.setPicking(true);
  expect(debug.state.status).toBe("picking");
  expect(setMode).toHaveBeenLastCalledWith("pick");
  await debug.setPicking(true);
  const events = watched[0]?.events;
  events?.action({ type: "goto", url: web });
  events?.problem("newTab");
  events?.pointed({ kind: "button", name: "very-secret" });
  events?.pointed(undefined);
  expect(pointed.mock.calls).toEqual([
    [{ kind: "button", name: "••••" }],
    [undefined],
  ]);
  events?.picked(button);
  await vi.waitFor(() => expect(picked).toHaveLength(1));
  expect(picked[0]).toMatchObject({
    name: "Save ••••",
    locator: { role: "button", name: "Save" },
  });
  expect(debug.state.status).toBe("paused");
  events?.picked({ ...button, locators: [] });
  events?.picked(undefined);
  await vi.waitFor(() =>
    expect(picked).toEqual([picked[0], undefined, undefined]),
  );
  expect(await debug.tryLocator({ text: "${word}" })).toEqual({
    count: 2,
    better: [{ css: "main > button" }],
  });
  expect(tryLocator).toHaveBeenCalledWith({ text: "Save" });

  await debug.setPicking(true);
  await debug.resume("nextStep", []);
  expect(setMode).toHaveBeenLastCalledWith("off");
  await reach("done");
  await debug.setPicking(true);
  expect(debug.state.status).toBe("done");
  await expect(debug.resume("nextStep", [])).rejects.toThrow();
  events?.closed();
  await ended;
  await expect(debug.tryLocator({ text: "Save" })).rejects.toThrow();
});

it("ends when it is stopped in the middle of a step", async () => {
  const { debug, reach, ended, close } = await debugging(three, {
    execute: () => new Promise(() => {}),
  });
  await reach("paused");
  await debug.resume("breakpoint", []);
  expect(debug.state.status).toBe("running");
  debug.stop();
  expect(await ended).toEqual({});
  expect(close).toHaveBeenCalledOnce();
});

it("tells why the browser did not open", async () => {
  const { prepared, debug, ended } = await debugging(three);
  debug.stop();
  await ended;
  const another = new StepDebugger({
    project: prepared.project,
    test: debug.test,
    labels,
    events: { changed: () => {}, pointed: () => {}, picked: () => {} },
  });
  const { error } = await debugTest(prepared, { open: vi.fn() }, another);
  expect(error).toBe("browser นี้ run ทีละ step ไม่ได้");
  expect(another.state.status).toBe("closed");
});

it("runs to a breakpoint and starts pointing there, once", async () => {
  const { debug, ended, reach, executed, setMode, states } = await debugging(
    three,
    { inspect: true, breakpoints: [{ phase: "steps", index: 1 }] },
  );
  await reach("picking", 1);
  expect(executed).toEqual([{ goto: "/" }, { goto: "/one" }]);
  expect(setMode.mock.calls).toEqual([["pick"]]);
  await debug.resume("nextStep", []);
  await reach("paused", 2);
  expect(states.filter(({ status }) => status === "picking")).toHaveLength(1);
  debug.stop();
  await ended;
});

it("points at the page where a step failed", async () => {
  const { debug, ended, reach, executed } = await debugging(
    "name: a\nsteps:\n  - use: login\n    with: { user: ann }\n  - goto: /end\n",
    {
      inspect: true,
      execute: async (step) => {
        if ("click" in step) throw new Error("not there");
      },
    },
  );
  const { next } = await reach("picking", 0);
  expect(next).toMatchObject({ isFirst: false, error: "not there" });
  expect(executed).toHaveLength(2);
  debug.stop();
  await ended;
});

it("only waits when the page cannot be pointed at", async () => {
  const { debug, ended, reach, setMode } = await debugging(three, {
    inspect: true,
    breakpoints: [{ phase: "steps", index: 0 }],
  });
  setMode.mockRejectedValueOnce(new Error("no page"));
  await vi.waitFor(() => expect(setMode).toHaveBeenCalledTimes(2));
  expect((await reach("paused", 0)).next).toBeDefined();
  debug.stop();
  await ended;
});
