import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Results, Step } from "@probevia/schema";
import { afterEach, expect, it, vi } from "vitest";
import {
  type Driver,
  importPool,
  listPools,
  type PoolProject,
  PoolShortageError,
  prepareRun,
  readConfig,
  readPoolRows,
  rebuildHistory,
  releasePoolRows,
  releasePoolRun,
  run,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

afterEach(() => {
  vi.useRealTimers();
});

const config = (rest = "") =>
  `version: 1\nname: s\ntargets: { web: { baseUrl: https://a.example } }\nenvironments: { uat: {}, dev: {} }\ndefaultEnv: uat\n${rest}`;
const yaml = (steps: string, rest = "") => `name: a\n${rest}steps:\n${steps}`;
const seed = (...numbers: number[]) =>
  `number,name\n${numbers.map((number) => `${number},n${number}\n`).join("")}`;

const phone = "pools/uat/phone.csv";
const usesPhone = yaml(
  '  - goto: /\n  - goto: "/${pool.phone.number}/${pool.phone.name}"\n',
);

interface Trial {
  fail?: (step: Step, count: number) => boolean;
  during?: (step: Step) => Promise<unknown>;
  retries?: number;
}

async function start(
  cwd: string,
  { fail = () => false, during, retries = 0 }: Trial = {},
) {
  const seen: string[] = [];
  const driver: Driver = {
    open: async () => ({
      execute: async (step) => {
        if ("goto" in step) seen.push(step.goto);
        await during?.(step);
        if (fail(step, seen.length)) throw new Error("พัง 0812345678");
      },
      screenshot: async () => Buffer.from("png"),
      close: async () => {},
    }),
  };
  const prepared = await prepareRun({ cwd, overrides: { retries } });
  const result = await run(prepared, driver);
  return { seen, result, prepared };
}

async function shop(files: Record<string, string>, settings = "") {
  const cwd = await project({
    "probevia.config.yaml": config(settings),
    ...files,
  });
  const opened = async (environment?: string): Promise<PoolProject> => ({
    root: cwd,
    config: await readConfig(join(cwd, "probevia.config.yaml")),
    environment,
  });
  const states = async (pool = "phone") =>
    (await readPoolRows(await opened(), pool)).map(({ status }) => status);
  return { cwd, opened, states };
}

it("gives every test its own row, and records which one", async () => {
  const { cwd, opened, states } = await shop({
    [phone]: seed(1, 2, 3),
    "tests/a.probe.yaml": usesPhone,
    "tests/b.probe.yaml": usesPhone,
  });
  const { seen, result } = await start(cwd);
  expect(seen).toEqual(["/", "/1/n1", "/", "/2/n2"]);
  expect(result.tests.map(({ pools }) => pools)).toEqual([
    [{ pool: "phone", row: 1, values: { name: "n1", number: "1" } }],
    [{ pool: "phone", row: 2, values: { name: "n2", number: "2" } }],
  ]);
  expect(await states()).toEqual(["used", "used", "available"]);
  const [first] = await readPoolRows(await opened(), "phone");
  expect(first).toMatchObject({
    runId: result.id,
    testFile: "tests/a.probe.yaml",
    testName: "a",
  });
});

it("gives the row back when the test fails before the step that uses it", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": usesPhone,
  });
  const reserved: string[][] = [];
  const { result } = await start(cwd, {
    fail: () => true,
    during: async () => reserved.push(await states()),
  });
  expect(result.status).toBe("failed");
  expect(result.tests[0]).not.toHaveProperty("pools");
  expect(reserved).toEqual([["reserved"]]);
  expect(await states()).toEqual(["available"]);
});

it("keeps the row as used when the step that uses it fails", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": usesPhone,
  });
  await start(cwd, { fail: (step) => "goto" in step && step.goto !== "/" });
  expect(await states()).toEqual(["used"]);
});

it("stops before starting when a pool is too small", async () => {
  const { cwd } = await shop({
    [phone]: seed(1),
    "pools/uat/coupon.csv": "code\n",
    "tests/a.probe.yaml": usesPhone,
    "tests/b.probe.yaml": usesPhone,
    "tests/c.probe.yaml": yaml('  - goto: "/${pool.coupon.code}"\n'),
  });
  const error = await start(cwd).catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(PoolShortageError);
  const { shortages, diagnostics } = error as PoolShortageError;
  expect(shortages).toEqual([
    { pool: "phone", environment: "uat", needed: 2, available: 1 },
    { pool: "coupon", environment: "uat", needed: 1, available: 0 },
  ]);
  expect(diagnostics[0]).toEqual({
    file: join(cwd, phone),
    message:
      'pool "phone" ใน environment "uat" มีแถวว่างไม่พอ ต้องใช้ 2 แถว เหลือ 1 แถว ขาดอีก 1 แถว',
  });
  const left = await readdir(join(cwd, "probevia-results"));
  expect(left.filter((name) => !name.startsWith("history.db"))).toEqual([]);
});

it("takes a new row for a retry after the first one was used", async () => {
  const files = { "tests/a.probe.yaml": usesPhone };
  const failOnce = (step: Step, count: number) =>
    "goto" in step && step.goto !== "/" && count < 3;
  const many = await shop({ [phone]: seed(1, 2), ...files });
  const { seen, result } = await start(many.cwd, {
    fail: failOnce,
    retries: 1,
  });
  expect(seen).toEqual(["/", "/1/n1", "/", "/2/n2"]);
  expect(result.tests[0]).toMatchObject({
    flaky: true,
    pools: [{ row: 1 }, { row: 2 }],
  });
  const one = await shop({ [phone]: seed(1), ...files });
  const short = await start(one.cwd, { fail: failOnce, retries: 3 });
  expect(short.seen).toEqual(["/", "/1/n1"]);
  expect(short.result.tests[0]?.error).toBe("พัง 0812345678");
});

it("keeps the same row for a retry when it was not used yet", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": usesPhone,
  });
  const { seen } = await start(cwd, {
    fail: (_step, count) => count === 1,
    retries: 1,
  });
  expect(seen).toEqual(["/", "/", "/1/n1"]);
  expect(await states()).toEqual(["used"]);
});

it("follows a pool through reusable steps and their parameters", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1, 2),
    "pools/uat/coupon.csv": "code\nc1\nc2\n",
    "flows/open.flow.yaml":
      'name: x\nparams: { to: null, plain: p }\nsteps:\n  - goto: "/${plain}"\n  - goto: "/${to}"\n  - goto: "/${pool.coupon.code}"\n',
    "tests/a.probe.yaml": yaml(
      '  - use: open\n    with: { to: "${pool.phone.number}" }\n',
    ),
  });
  const { prepared, seen } = await start(cwd, {
    fail: (step) => "goto" in step && step.goto === "/1",
  });
  expect(prepared.tests[0]?.pools).toEqual(["phone", "coupon"]);
  expect(seen).toEqual(["/p", "/1"]);
  expect(await states("phone")).toEqual(["used", "available"]);
  expect(await states("coupon")).toEqual(["available", "available"]);
});

it("reads pools from TypeScript, and knows them before the run", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1, 2, 3),
    "pools/uat/my-coupon.csv": "code\nc1\nc2\n",
    "flows/open.flow.yaml":
      'name: x\nsteps:\n  - goto: "/flow/${pool.phone.number}"\n  - use: open2\n',
    "flows/open2.flow.yaml": 'name: y\nsteps:\n  - goto: "/end"\n',
    "tests/a.probe.ts": `import { test } from "@probevia/test";
test("direct", async (p) => {
  await p.goto("/start");
  await p.goto("/" + p.pool.phone.number + "/" + p.pool["my-coupon"].code);
});
test("flow", async (p) => { await p.use("open"); });
test("typo", async (p) => { await p.goto("/" + p.pool.phone.numbr); });
test("hidden", async (p) => {
  const name = "pho" + "ne";
  await p.goto("/" + p.pool[name].number);
});
`,
  });
  const { prepared, seen, result } = await start(cwd);
  expect(prepared.tests.map(({ pools }) => pools)).toEqual([
    ["phone", "my-coupon"],
    ["phone"],
    ["phone"],
    [],
  ]);
  expect(seen).toEqual(["/start", "/1/c1", "/flow/2", "/end", "/3"]);
  expect(result.tests[2]?.error).toBe(
    'pool "phone" ไม่มีคอลัมน์ "numbr" หมายถึง "number" ใช่ไหม ที่มีคือ number, name',
  );
  expect(result.tests[2]?.errorAt).toMatchObject({ line: 7 });
  expect(await states("phone")).toEqual(["used", "used", "used"]);
});

it("says which pool a TypeScript test could not get a row from", async () => {
  const { cwd } = await shop({
    [phone]: seed(),
    "tests/a.probe.ts": `import { test } from "@probevia/test";
test("hidden", async (p) => {
  const name = "pho" + "ne";
  await p.goto("/" + p.pool[name].number);
});
`,
  });
  const { result } = await start(cwd);
  expect(result.tests[0]?.error).toContain("ต้องใช้ 1 แถว เหลือ 0 แถว");
});

it("explains a pool, a column or a file that is wrong", async () => {
  const problemsOf = async (files: Record<string, string>, step: string) => {
    const { cwd } = await shop({
      ...files,
      "tests/a.probe.yaml": yaml(`  - goto: "${step}"\n`),
    });
    const found = await failure(() => prepareRun({ cwd }));
    return found.map(({ line, message }) => [line, message]);
  };
  const files = { [phone]: seed(1), "pools/uat/no good.csv": "x\n" };
  expect(await problemsOf(files, "/${pool.phon.number}")).toEqual([
    [3, 'ไม่มี pool "phon" ใน environment นี้ หมายถึง "phone" ใช่ไหม ที่มีคือ phone'],
  ]);
  expect(await problemsOf({}, "/${pool.phone.number}")).toEqual([
    [3, 'ไม่มี pool "phone" ใน environment นี้ ที่มีคือ ยังไม่มี'],
  ]);
  expect(await problemsOf(files, "/${pool.phone.numbr}")).toEqual([
    [
      3,
      'pool "phone" ไม่มีคอลัมน์ "numbr" หมายถึง "number" ใช่ไหม ที่มีคือ number, name',
    ],
  ]);
  expect(await problemsOf(files, "/${pool.phone}")).toEqual([
    [3, 'variable "${pool.phone}" เขียนไม่ถูกรูปแบบ'],
  ]);
  const broken = async (text: string) =>
    problemsOf({ [phone]: text }, "/${pool.phone.number}");
  expect(await broken("number,name\n1,a\n2\n")).toEqual([
    [3, "จำนวนช่องไม่เท่ากับหัวตาราง"],
  ]);
  expect(await broken('number\n"1\n')).toEqual([
    [expect.any(Number), "CSV ผิดรูปแบบ ตรวจเครื่องหมายคำพูดในไฟล์"],
  ]);
  expect(await broken("")).toEqual([
    [undefined, "ไฟล์นี้ว่าง บรรทัดแรกต้องเป็นชื่อคอลัมน์"],
  ]);
  expect(await broken("number,number,my name\n")).toEqual([
    [1, 'มีคอลัมน์ "number" ซ้ำกัน'],
    [1, expect.stringContaining('ชื่อคอลัมน์ "my name" ใช้ไม่ได้')],
  ]);
});

it("does not take a pool value outside the steps", async () => {
  const { cwd } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": yaml(
      "  - goto: /\n",
      'variables: { x: "${pool.phone.number}" }\n',
    ),
  });
  expect(await failure(() => prepareRun({ cwd }))).toMatchObject([
    { message: 'ใช้ "${pool.phone.number}" ได้เฉพาะใน step ของ test' },
  ]);
});

it("keeps what was used when the file changes", async () => {
  const { cwd, opened, states } = await shop({
    [phone]: seed(1, 2),
    "tests/a.probe.yaml": usesPhone,
  });
  await start(cwd);
  await writeFile(join(cwd, phone), "name,number\nn3,3\nn1,1\nn1,1\nn2,2\n");
  expect(await states()).toEqual(["available", "used", "available"]);
  await writeFile(join(cwd, phone), seed(2));
  expect(await listPools(await opened())).toMatchObject([
    { name: "phone", available: 1, reserved: 0, used: 0 },
  ]);
  await writeFile(join(cwd, phone), seed(1, 2));
  expect(await states()).toEqual(["used", "available"]);
});

it("remembers used rows after history.db is rebuilt or lost", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1, 2),
    "pools/uat/secret.csv": "password\npa55word\n",
    "tests/a.probe.yaml": yaml(
      '  - goto: "/${pool.phone.number}/${pool.secret.password}"\n',
    ),
  });
  const { result } = await start(cwd);
  const [test] = result.tests;
  const status = "passed";
  const startedAt = result.startedAt.toISOString();
  const durationMs = 1;
  const results: Results = {
    version: 2,
    id: result.id,
    environment: "uat",
    status,
    startedAt,
    durationMs,
    capture: {
      screenshots: "off",
      video: "off",
      network: false,
      storage: false,
    },
    tests: [
      {
        file: "tests/a.probe.yaml",
        name: "a",
        tags: [],
        browser: "chromium",
        status,
        startedAt,
        durationMs,
        steps: [],
        ...(test?.pools ? { pools: test.pools } : {}),
      },
    ],
  };
  await writeFile(join(result.dir, "results.json"), JSON.stringify(results));
  const resultsDir = join(cwd, "probevia-results");
  await rebuildHistory(resultsDir);
  expect(await states("secret")).toEqual(["used"]);
  await rm(join(resultsDir, "history.db"));
  expect(await states()).toEqual(["used", "available"]);
  expect(await states("secret")).toEqual(["available"]);
});

it("hides secret columns everywhere", async () => {
  const { cwd, opened } = await shop(
    {
      "pools/uat/account.csv":
        "user,password,pin\nann,pa55word,12\nbob,other-one,34\n",
      "tests/a.probe.yaml": yaml(
        '  - goto: "/${pool.account.password}/${pool.account.pin}"\n',
      ),
    },
    "pools: { account: { secret: [pin], warnAt: 2 } }\n",
  );
  const { seen, result, prepared } = await start(cwd);
  expect(seen).toEqual(["/pa55word/12"]);
  expect(prepared.project.secrets.mask("pa55word 12 ann")).toBe(
    "•••• •••• ann",
  );
  expect(result.tests[0]?.pools).toEqual([
    { pool: "account", row: 1, values: { user: "ann" } },
  ]);
  const [row] = await readPoolRows(await opened(), "account");
  expect(row?.values).toEqual({ user: "ann", password: null, pin: null });
  expect(await listPools(await opened())).toMatchObject([
    {
      warnAt: 2,
      columns: [
        { name: "user", secret: false },
        { name: "password", secret: true },
        { name: "pin", secret: true },
      ],
    },
  ]);
});

it("gives a running test another row when its row was released", async () => {
  const { cwd, opened, states } = await shop({
    [phone]: seed(1, 2),
    "tests/a.probe.yaml": usesPhone,
  });
  let released = 0;
  const { seen } = await start(cwd, {
    during: async (step) => {
      if (!("goto" in step) || step.goto !== "/") return;
      const place = await opened();
      const [row] = await readPoolRows(place, "phone");
      released = await releasePoolRows(place, "phone", [row?.key ?? ""]);
    },
  });
  expect(released).toBe(1);
  expect(seen).toEqual(["/", "/2/n2"]);
  expect(await states()).toEqual(["available", "used"]);
});

it("releases the rows of a finished run, but not of one that is going", async () => {
  const { cwd, opened, states } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": usesPhone,
  });
  const refused: string[] = [];
  const { result } = await start(cwd, {
    during: async () => {
      const [row] = await readPoolRows(await opened(), "phone");
      const [problem] = await failure(async () =>
        releasePoolRun(await opened(), "phone", row?.runId ?? ""),
      );
      refused.push(problem?.message ?? "");
    },
  });
  expect(refused[0]).toBe("run นี้ยังทำงานอยู่ หยุดก่อนแล้วค่อยคืนแถว");
  const place = await opened();
  expect(await releasePoolRun(place, "phone", "other")).toBe(0);
  expect(await releasePoolRun(place, "phone", result.id)).toBe(1);
  expect(await states()).toEqual(["available"]);
});

it("adds rows from another file or from pasted text", async () => {
  const { cwd, opened } = await shop({ "in.csv": '\ufeffb,a\n"x, y",1\n' });
  const place = await opened("dev");
  const file = join(cwd, "pools/dev/new.csv");
  expect(await importPool(place, "new", { file: join(cwd, "in.csv") })).toEqual(
    { file, added: 1, repeated: 0 },
  );
  const text = 'a,b\n1,"x, y"\n2,"say ""hi"""\n';
  expect(await importPool(place, "new", { text })).toMatchObject({
    added: 1,
    repeated: 1,
  });
  expect(await readFile(file, "utf8")).toBe('b,a\n"x, y",1\n"say ""hi""",2\n');
  const rows = await importPool(place, "new", { text: "z,3\nz,3\nw,4\n" });
  expect(rows).toMatchObject({ added: 2, repeated: 0 });
  expect(await readFile(file, "utf8")).toMatch(/2\nz,3\nw,4\n$/);
  const problem = async (
    name: string,
    source: { file: string } | { text: string },
  ) => (await failure(() => importPool(place, name, source)))[0]?.message;
  expect(await problem("new", { text: "a,c\n1,2\n" })).toBe(
    'คอลัมน์ไม่ตรงกับ pool "new" ที่มีคือ b, a',
  );
  expect(await problem("new", { text: "x,1\ny\n" })).toBe(
    "จำนวนช่องไม่เท่ากับหัวตาราง",
  );
  expect(await problem("new", { text: "B,c\n1,2\n" })).toContain("ที่มีคือ b, a");
  expect(await problem("../x", { text })).toContain('ชื่อ pool "../x" ใช้ไม่ได้');
  expect(await problem("new", { file: join(cwd, "no.csv") })).toBe(
    "อ่านไฟล์นี้ไม่ได้",
  );
});

const asThaiWindows = (text: string) =>
  Uint8Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    return code < 128 ? code : code - 0x0e00 + 0xa0;
  });

it("keeps the Thai text of a CSV that Excel saved on a Thai Windows", async () => {
  const { cwd, opened } = await shop({});
  const place = await opened("dev");
  const given = join(cwd, "in.csv");
  await writeFile(given, asThaiWindows("ชื่อ\r\nสมชาย\r\n"));
  expect(await importPool(place, "new", { file: given })).toMatchObject({
    added: 1,
  });
  const file = join(cwd, "pools/dev/new.csv");
  expect(await readFile(file, "utf8")).toBe("ชื่อ\nสมชาย\n");
});

it("reads and extends a pool that was saved as Thai Windows text", async () => {
  const { cwd, opened } = await shop({ "pools/dev/new.csv": "" });
  const place = await opened("dev");
  const file = join(cwd, "pools/dev/new.csv");
  await writeFile(file, asThaiWindows("ชื่อ\nสมชาย\n"));
  expect(
    await importPool(place, "new", { text: "ชื่อ\nสมชาย\nสมหญิง\n" }),
  ).toMatchObject({ added: 1, repeated: 1 });
  expect(
    (await readPoolRows(place, "new")).map(({ values }) => values),
  ).toEqual([{ ชื่อ: "สมชาย" }, { ชื่อ: "สมหญิง" }]);
  expect([...(await readFile(file))]).toEqual([
    ...asThaiWindows("ชื่อ\nสมชาย\nสมหญิง\n"),
  ]);
});

it("chooses the environment like a run does", async () => {
  const { opened } = await shop({ [phone]: seed(1) });
  const place = await opened();
  expect(await listPools({ ...place, environment: "dev" })).toEqual([]);
  expect(
    await failure(() => listPools({ ...place, environment: "uta" })),
  ).toMatchObject([{ message: expect.stringContaining('หมายถึง "uat"') }]);
  const { defaultEnv: _none, ...without } = place.config;
  expect(
    await failure(() => listPools({ ...place, config: without })),
  ).toMatchObject([{ message: expect.stringContaining("มีหลาย environment") }]);
  const single = { ...without, environments: { uat: {} } };
  expect(await listPools({ ...place, config: single })).toHaveLength(1);
  expect(await failure(() => readPoolRows(place, "nope"))).toHaveLength(1);
});

it("shows a broken file in the list of pools", async () => {
  const { opened } = await shop({ [phone]: "a\n1,2\n" });
  expect(await listPools(await opened())).toMatchObject([
    { name: "phone", columns: [], problems: [{ line: 2 }] },
  ]);
  expect(
    await failure(async () => readPoolRows(await opened(), "phone")),
  ).toMatchObject([{ line: 2 }]);
});

const program = `
  const { prepareRun, run } = await import(${JSON.stringify(
    new URL("../dist/index.js", import.meta.url).href,
  )});
  const [cwd, hang] = process.argv.slice(1);
  const execute = async (step) => {
    if (step.goto === "/") return;
    console.log(step.goto);
    if (hang) await new Promise((resolve) => setTimeout(resolve, 60000));
  };
  const open = async () => ({ execute, screenshot: async () => Buffer.from(""), close: async () => {} });
  const prepared = await prepareRun({ cwd, overrides: { timeout: "60s" } });
  const result = await run(prepared, { open });
  process.exitCode = result.status === "passed" ? 0 : 1;`;

function runElsewhere(cwd: string, hang = ""): ChildProcess {
  return spawn(
    process.execPath,
    ["--input-type=module", "-e", program, cwd, hang],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
}

it("never gives one row to two programs", async () => {
  const programs = 5;
  const tests = 4;
  const total = programs * tests;
  const { cwd, states } = await shop({
    [phone]: seed(...Array.from({ length: total }, (_, index) => index)),
    ...Object.fromEntries(
      Array.from({ length: tests }, (_, index) => [
        `tests/${index}.probe.yaml`,
        usesPhone,
      ]),
    ),
  });
  await mkdir(join(cwd, "probevia-results"));
  let printed = "";
  const codes = await Promise.all(
    Array.from({ length: programs }, async () => {
      const child = runElsewhere(cwd);
      child.stdout?.on("data", (data) => {
        printed += data;
      });
      return (await once(child, "close"))[0];
    }),
  );
  expect(codes).toEqual(codes.map(() => 0));
  const rows = printed.trim().split("\n");
  expect(rows).toHaveLength(total);
  expect(new Set(rows).size).toBe(total);
  expect(new Set(await states())).toEqual(new Set(["used"]));
}, 60_000);

it("takes back the reserved row of a program that was killed", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1),
    "pools/uat/coupon.csv": "code\nc1\n",
    "tests/a.probe.yaml": yaml(
      '  - goto: "/${pool.phone.number}"\n  - goto: "/${pool.coupon.code}"\n',
    ),
  });
  const child = runElsewhere(cwd, "hang");
  await once(child.stdout as NonNullable<ChildProcess["stdout"]>, "data");
  expect(await states("coupon")).toEqual(["reserved"]);
  child.kill("SIGKILL");
  await once(child, "close");
  expect(await states("coupon")).toEqual(["available"]);
  expect(await states("phone")).toEqual(["used"]);
}, 60_000);

it("says that a long run is alive, and forgets one that is silent", async () => {
  const { cwd, states } = await shop({
    [phone]: seed(1),
    "tests/a.probe.yaml": usesPhone,
  });
  await states();
  await mkdir(join(cwd, "probevia-results"), { recursive: true });
  await states();
  const edit = (...statements: string[]) => {
    const database = new DatabaseSync(join(cwd, "probevia-results/history.db"));
    try {
      for (const statement of statements) database.exec(statement);
      return database.prepare("SELECT * FROM pool_runs").all();
    } finally {
      database.close();
    }
  };
  const reserve =
    "UPDATE pool_rows SET status = 'reserved', run_id = 'far', test_file = 'f', test_name = 't'";
  edit(
    reserve,
    `INSERT INTO pool_runs VALUES ('far', 'another-${hostname()}', 1, ${Date.now()})`,
  );
  expect(await states()).toEqual(["reserved"]);
  edit("UPDATE pool_runs SET seen_at = 0");
  expect(await states()).toEqual(["available"]);
  let seen: unknown[] = [];
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  await start(cwd, {
    during: async () => {
      edit("UPDATE pool_runs SET seen_at = 0");
      vi.advanceTimersByTime(16_000);
      seen = edit().map(({ seen_at }) => Number(seen_at) > 0);
    },
  });
  expect(seen).toEqual([true]);
  expect(edit()).toEqual([]);
});
