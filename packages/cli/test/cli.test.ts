import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Driver, listRuns } from "@probevia/core";
import { resultsSchema } from "@probevia/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cartRoute,
  loginRoute,
  startMockvia,
} from "../../core/test/fake-mockvia.js";
import { supportsColor } from "../src/color.js";
import { type CliContext, execute } from "../src/index.js";

let cwd: string;
let output: string[];

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "probevia-cli-"));
  output = [];
});

afterEach(() => rm(cwd, { recursive: true, force: true }));

function cli(args: string[], extra: Partial<CliContext> = {}) {
  return execute(args, {
    cwd,
    processEnv: {},
    interactive: false,
    write: (text) => output.push(text),
    out: (text) => output.push(text),
    err: (text) => output.push(text),
    ask: async () => undefined,
    ...extra,
  });
}

const printed = () => output.join("\n");

const screenshot = async () => Buffer.from("png");

const driver = (error?: string): Driver => ({
  open: async () => ({
    execute: async () => {
      if (error) throw new Error(error);
    },
    screenshot,
    close: async () => {},
  }),
});

async function addTest(name: string, content: string) {
  await mkdir(join(cwd, "tests"), { recursive: true });
  await writeFile(join(cwd, "tests", `${name}.probe.yaml`), content);
}

const open = "steps:\n  - goto: https://example.com\n";

describe("exit code of run", () => {
  it("is 0 when every test passes", async () => {
    await addTest("a", `name: a\n${open}`);
    expect(await cli(["run"], { driver: driver() })).toBe(0);
    expect(printed()).toMatch(/✓ goto https:\/\/example.com \(\d+ ms\)/);
    expect(printed()).toContain("ผ่าน 1 พัง 0 จาก 1 test");
  });

  it("is 1 when a test fails, without printing secrets", async () => {
    await writeFile(join(cwd, ".env"), "QA_PASSWORD=pa55word\n");
    await addTest("a", `name: a\n${open}  - press: Enter\n`);
    const code = await cli(["run"], { driver: driver("pa55word rejected") });
    expect(code).toBe(1);
    expect(printed()).toContain(
      "      •••• rejected\n      tests/a.probe.yaml:3:5\n",
    );
    expect(printed()).toContain("\n  - press Enter (ข้าม)");
  });

  it("shows the line of an error in a TypeScript test", async () => {
    await mkdir(join(cwd, "tests"));
    await writeFile(
      join(cwd, "tests/a.probe.ts"),
      'import { test } from "@probevia/test";\ntest("a", () => {\n  throw new Error("boom");\n});\n',
    );
    expect(await cli(["run"])).toBe(3);
    expect(printed()).toContain("  - a tests/a.probe.ts");
    expect(await cli(["run"], { driver: driver() })).toBe(1);
    expect(printed()).toContain("\na\n  boom\n  tests/a.probe.ts:3:9\n✗ a");
  });

  it("prints the steps of hooks under their own heading", async () => {
    const hooks =
      "beforeEach:\n  - goto: https://a.example\nafterEach:\n  - press: Enter\n";
    await addTest("a", `name: a\n${hooks}${open}`);
    expect(await cli(["run"], { driver: driver() })).toBe(0);
    expect(printed().replaceAll(/\d+ ms/g, "0 ms")).toContain(
      "\na\n  ก่อน test\n  ✓ goto https://a.example (0 ms)\n  test\n  ✓ goto https://example.com (0 ms)\n  หลัง test\n  ✓ press Enter (0 ms)\n✓ a",
    );
  });

  it("is 0 when a retry passes, and says that the test is flaky", async () => {
    await addTest("a", `name: a\n${open}`);
    let runs = 0;
    const flaky: Driver = {
      open: async () => {
        runs += 1;
        return driver(runs === 1 ? "slow" : undefined).open({} as never);
      },
    };
    expect(await cli(["run", "--retries", "2"], { driver: flaky })).toBe(0);
    expect(printed()).toContain("  พัง กำลัง run ซ้ำ รอบที่ 2 จากไม่เกิน 3\n");
    expect(printed()).toMatch(/✓ a flaky ผ่านในรอบที่ 2 \(\d+ ms\)/);
    expect(printed()).toContain("ผ่าน 1 (flaky 1) พัง 0 จาก 1 test");
    const folder = (await readdir(join(cwd, "probevia-results"))).find(
      (name) => name !== "history.db",
    );
    const results = JSON.parse(
      await readFile(
        join(cwd, "probevia-results", folder ?? "", "results.json"),
        "utf8",
      ),
    );
    expect(results.tests[0]).toMatchObject({
      flaky: true,
      attempts: [
        { error: "slow", errorAt: { file: "tests/a.probe.yaml", line: 3 } },
        { status: "passed" },
      ],
    });
    expect(await cli(["run", "--retries", "-1"])).toBe(2);
  });

  it("shows an error outside a step before it runs the test again", async () => {
    await mkdir(join(cwd, "tests"));
    await writeFile(
      join(cwd, "tests/a.probe.ts"),
      'import { test } from "@probevia/test";\ntest("a", () => {\n  throw new Error("boom");\n});\n',
    );
    expect(await cli(["run", "--retries", "1"], { driver: driver() })).toBe(1);
    const failed = "  boom\n  tests/a.probe.ts:3:9\n";
    expect(printed()).toContain(
      `\na\n${failed}  พัง กำลัง run ซ้ำ รอบที่ 2 จากไม่เกิน 2\n${failed}✗ a`,
    );
  });

  it("is 1 when the browser cannot open", async () => {
    await addTest("a", `name: a\n${open}`);
    const broken: Driver = {
      open: async () => {
        throw new Error("no browser");
      },
    };
    expect(await cli(["run"], { driver: broken })).toBe(1);
    expect(printed()).toContain("\na\n  no browser\n✗ a");
  });

  it("tells the browsers of one test apart", async () => {
    await addTest("a", `name: a\nbrowsers: [chromium, firefox]\n${open}`);
    await addTest("b", `name: b\n${open}`);
    expect(await cli(["run"], { driver: driver() })).toBe(0);
    expect(printed()).toContain(
      "chromium, firefox\nเลือก 2 จาก 2 test รวม 3 รอบตาม browser",
    );
    expect(printed()).toContain("\na (firefox)\n");
    expect(printed()).toMatch(/✓ a \(chromium\) \(\d+ ms\)/);
    expect(printed()).toContain("ผ่าน 3 พัง 0 จาก 3 รอบ");
    output = [];
    await cli(["run", "--browser", "webkit"], { driver: driver() });
    expect(printed()).toContain("webkit\nเลือก 2 จาก 2 test\n");
    expect(printed()).toContain("\na\n");
    output = [];
    await cli(["run", "--browser", "all"], { driver: driver() });
    expect(printed()).toContain(
      "chromium, firefox, webkit\nเลือก 2 จาก 2 test รวม 6 รอบตาม browser",
    );
  });

  it("uses the project of the path before the one of the folder", async () => {
    await addTest("a", `name: a\n${open}`);
    await writeFile(
      join(cwd, "probevia.config.yaml"),
      "version: 1\nname: found\n",
    );
    const outside = { cwd: join(cwd, "other"), driver: driver() };
    await mkdir(outside.cwd);
    await writeFile(
      join(outside.cwd, "probevia.config.yaml"),
      "version: 1\nname: other\n",
    );
    const folder = join("..", "tests");
    expect(await cli(["run", folder], outside)).toBe(0);
    expect(printed()).toContain("found");
  });

  it("says when a fallback locator was used", async () => {
    await addTest("a", `name: a\n${open}`);
    const fallback: Driver = {
      open: async () => ({
        execute: async (_step, context) => context.usedFallback('css "#a"'),
        screenshot: async () => {
          throw new Error("crashed");
        },
        close: async () => {},
      }),
    };
    const config =
      "version: 1\nname: a\nsettings:\n  capture: { screenshots: every-step }\n";
    await writeFile(join(cwd, "probevia.config.yaml"), config);
    expect(await cli(["run", "--headed"], { driver: fallback })).toBe(0);
    expect(printed()).toContain('ใช้ locator สำรอง css "#a"');
    expect(printed()).toContain("ถ่ายภาพไม่ได้: crashed");
  });

  it("writes the reports, and a copy of the JUnit file where asked", async () => {
    await addTest("a", `name: a\n${open}`);
    const args = ["run", "--junit", "ci/junit.xml"];
    expect(await cli(args, { driver: driver("broken") })).toBe(1);
    const report = /^report: (probevia-results\/.+)\/report\.html$/.exec(
      output.at(-1) ?? "",
    )?.[1];
    const files = await readdir(join(cwd, report ?? ""));
    expect(files.sort()).toEqual([
      "assets",
      "junit.xml",
      "report.html",
      "results.json",
    ]);
    expect(await readFile(join(cwd, "ci/junit.xml"), "utf8")).toBe(
      await readFile(join(cwd, report ?? "", "junit.xml"), "utf8"),
    );
  });

  it("is 2 when a file is wrong, and shows the line", async () => {
    await addTest("a", "name: a\nsteps:\n  - clik: b\n");
    expect(await cli(["run"], { driver: driver() })).toBe(2);
    expect(printed()).toContain("tests/a.probe.yaml:3:5 step");
  });

  it("is 2 when nothing matches", async () => {
    expect(await cli(["run"])).toBe(2);
    expect(printed()).toContain("ไม่พบ test file");
    await addTest("a", `name: a\n${open}`);
    expect(await cli(["run", "--grep", "zzz"])).toBe(2);
    expect(printed()).toContain("เลือก 0 จาก 1 test\nไม่มี test ที่ตรงกับเงื่อนไข");
  });

  it("is 3, not 0, while there is no browser driver", async () => {
    await addTest("a", `name: a\ntags: [x]\n${open}`);
    await addTest("b", `name: b\ntags: [y]\n${open}`);
    await addTest("c", `name: c\nenv: [prod]\n${open}`);
    expect(await cli(["run", "--tag", "x", "--tag", "y"])).toBe(3);
    expect(printed()).toContain("เลือก 2 จาก 3 test");
    expect(printed()).toContain("ยังไม่ได้ run");
    await cli(["run"]);
    expect(printed()).toContain("ข้าม 1 test");
  });

  it("is 2 for a flag that does not exist or has a bad value", async () => {
    expect(await cli(["run", "--nope"])).toBe(2);
    expect(await cli(["run", "--timeout", "5"])).toBe(2);
    expect(await cli(["run", "--browser", "ie"])).toBe(2);
  });
});

describe("--reporter", () => {
  const failing = `${open}  - press: Enter\n`;
  const onlyA: Driver = {
    open: async ({ testFile }) => ({
      execute: async () => {
        if (testFile.includes("a.probe")) throw new Error("broken");
      },
      screenshot,
      close: async () => {},
    }),
  };

  it("pretty shows where the picture of a broken step is", async () => {
    await addTest("a", `name: a\n${failing}`);
    await cli(["run"], { driver: onlyA });
    const path = /^ {2}ภาพ: (probevia-results\/.+\/01-failed\.png)$/m.exec(
      printed(),
    )?.[1];
    expect(await readFile(join(cwd, path ?? ""), "utf8")).toBe("png");
  });

  it("pretty shows only pictures that a retry did not delete", async () => {
    await addTest("a", `name: a\n${failing}`);
    await cli(["run", "--retries", "1"], { driver: onlyA });
    const paths = [...printed().matchAll(/^ {2}ภาพ: (.+)$/gm)];
    expect(paths).toHaveLength(1);
    expect(await readFile(join(cwd, paths[0]?.[1] ?? ""), "utf8")).toBe("png");
  });

  it("dot prints one character per test, then what broke", async () => {
    await addTest("a", `name: a\n${failing}`);
    await addTest("b", `name: b\n${open}`);
    await addTest("c", `name: c\nenv: [prod]\n${open}`);
    expect(await cli(["run", "--reporter", "dot"], { driver: onlyA })).toBe(1);
    expect(output.slice(output.indexOf("F")).slice(0, 7)).toEqual([
      "F",
      ".",
      "\n",
      "\na",
      expect.stringMatching(/^ {2}✗ goto/),
      "      broken",
      "      tests/a.probe.yaml:3:5",
    ]);
    expect(printed()).toContain("ผ่าน 1 พัง 1 ข้าม 1 จาก 2 test");
  });

  it("json prints only the results, without secrets", async () => {
    await writeFile(join(cwd, ".env"), "QA_PASSWORD=pa55word\n");
    await addTest("a", `name: ค้นหา\n${failing}`);
    const errors: string[] = [];
    const code = await cli(["run", "--reporter", "json"], {
      driver: driver("pa55word rejected"),
      err: (text) => errors.push(text),
    });
    expect(code).toBe(1);
    expect(output).toHaveLength(1);
    expect(resultsSchema.parse(JSON.parse(printed())).tests[0]).toMatchObject({
      name: "ค้นหา",
      error: "•••• rejected",
    });
    expect(errors.at(-1)).toMatch(/^report: /);
  });

  it("uses color only where it is asked for", async () => {
    await addTest("a", `name: a\n${open}`);
    await cli(["run"], { driver: driver() });
    expect(printed()).not.toContain("\u001b");
    await cli(["run"], { driver: driver(), color: true });
    expect(printed()).toContain("\u001b[32m✓\u001b[39m");
  });

  it("is 2 for a name that does not exist", async () => {
    expect(await cli(["run", "--reporter", "spec"])).toBe(2);
  });
});

it.each([
  [true, {}, true],
  [false, {}, false],
  [undefined, {}, false],
  [true, { NO_COLOR: "1" }, false],
  [true, { CI: "true" }, false],
  [true, { TERM: "dumb" }, false],
])("supports color: terminal %s with %j is %s", (terminal, env, expected) => {
  expect(supportsColor(terminal, env)).toBe(expected);
});

it("installs the chosen browsers", async () => {
  const chosen: string[][] = [];
  const installBrowsers = async (
    browsers: readonly string[],
    extraArgs: readonly string[] = [],
  ) => {
    chosen.push([...browsers, ...extraArgs]);
    return 0;
  };
  expect(await cli(["install-browsers"], { installBrowsers })).toBe(0);
  await cli(["install-browsers", "firefox", "webkit"], { installBrowsers });
  await cli(["install-browsers", "all", "--with-deps"], { installBrowsers });
  expect(chosen).toEqual([
    ["chromium"],
    ["firefox", "webkit"],
    ["chromium", "firefox", "webkit", "--with-deps"],
  ]);
  expect(await cli(["install-browsers", "ie"], { installBrowsers })).toBe(2);
  expect(await cli(["install-browsers"])).toBe(3);
});

it("installs Chromium only when this computer has no browser", async () => {
  const chosen: string[][] = [];
  const context = (installed: boolean) => ({
    driver: { ...driver(), defaultBrowser: () => "chrome" as const },
    isBrowserInstalled: () => installed,
    installBrowsers: async (browsers: readonly string[]) => {
      chosen.push([...browsers]);
      return 0;
    },
  });
  expect(await cli(["install-browsers", "auto"], context(true))).toBe(0);
  expect(chosen).toEqual([]);
  expect(await cli(["install-browsers", "auto"], context(false))).toBe(0);
  expect(chosen).toEqual([["chromium"]]);
});

it("builds the run history again from the results", async () => {
  await addTest("a", `name: a\n${open}`);
  await cli(["run"], { driver: driver() });
  const history = join(cwd, "probevia-results/history.db");
  const [run] = (await listRuns(dirname(history), {}, { limit: 1 })).runs;
  expect(run).toMatchObject({ source: "cli", passed: 1 });
  await rm(history);
  expect(await cli(["history", "rebuild"])).toBe(0);
  expect(printed()).toContain("สร้างประวัติใหม่จาก 1 run ใน probevia-results");
  expect((await listRuns(dirname(history), {}, { limit: 1 })).runs).toEqual([
    run,
  ]);
});

it("prints help and version", async () => {
  expect(await cli(["--help"])).toBe(0);
  expect(await cli(["--version"])).toBe(0);
  expect(printed()).toContain("init");
  expect(output.at(-1)).toMatch(/^\d+\.\d+\.\d+/);
});

it("does not hide unexpected errors", async () => {
  const ask = async () => {
    throw new TypeError("bug");
  };
  await expect(cli(["init"], { interactive: true, ask })).rejects.toThrow(
    "bug",
  );
});

describe("init", () => {
  it("asks nothing with flags, and the result can be checked", async () => {
    const flags = ["--env", "dev=https://dev.example.com", "--timeout", "20s"];
    expect(
      await cli([
        "init",
        "--name",
        "shop",
        "--url",
        "https://example.com",
        ...flags.slice(0, 2),
        "--env",
        "staging=https://staging.example.com",
        "--browser",
        "firefox",
        "--template",
        "web",
      ]),
    ).toBe(0);
    expect(await cli(["run", "--env", "staging", ...flags.slice(2)])).toBe(3);
    expect(printed()).toContain("shop · environment staging · firefox");
    expect(await cli(["init", "--yes"])).toBe(2);
    expect(await cli(["init", "--yes", "--force"])).toBe(0);
    expect(printed()).toContain("คงไว้ .gitignore");
  });

  it("creates the project in a named folder", async () => {
    expect(await cli(["init", "shop", "--yes"])).toBe(0);
    const config = await readFile(
      join(cwd, "shop/probevia.config.yaml"),
      "utf8",
    );
    expect(config).toContain("name: shop");
    expect(config).toContain("http://localhost:3000");
  });

  it("uses the answers in a terminal, and stops when cancelled", async () => {
    const answers = {
      name: "asked",
      url: "https://example.com",
      environments: {},
      browser: "webkit" as const,
    };
    expect(await cli(["init"], { interactive: true })).toBe(1);
    const ask = async () => answers;
    expect(await cli(["init"], { interactive: true, ask })).toBe(0);
    expect(printed()).toContain('สร้าง project "asked" แล้ว');
  });

  it("refuses to guess outside a terminal", async () => {
    expect(await cli(["init"])).toBe(2);
    expect(printed()).toContain("--url");
  });

  it("explains a wrong --env", async () => {
    expect(await cli(["init", "--env", "dev"])).toBe(2);
    expect(await cli(["init", "--env", "dev=example"])).toBe(2);
    expect(printed()).toContain("dev=https://dev.example.com");
    expect(printed()).toContain('"example" ไม่ใช่ URL');
  });
});

describe("pool", () => {
  const usesPhone =
    'name: a\nsteps:\n  - goto: "https://example.com/${pool.phone.number}/${pool.phone.password}"\n';

  async function addProject() {
    await writeFile(
      join(cwd, "probevia.config.yaml"),
      "version: 1\nname: s\nenvironments: { uat: {}, dev: {} }\ndefaultEnv: uat\n",
    );
    await writeFile(join(cwd, "new.csv"), "number,password\n1,pa55word\n");
    await addTest("a", usesPhone);
  }

  it("adds rows, uses them once and gives them back", async () => {
    await addProject();
    expect(await cli(["pool", "list"])).toBe(0);
    expect(output.at(-1)).toContain("ยังไม่มี pool");
    expect(await cli(["pool", "import", "phone", "new.csv"])).toBe(0);
    expect(output.at(-1)).toBe("เพิ่ม 1 แถวใน pools/uat/phone.csv");
    expect(await cli(["pool", "import", "phone", "new.csv"])).toBe(0);
    expect(output.at(-1)).toContain("ข้ามแถวที่ซ้ำ 1 แถว");
    expect(await cli(["run"], { driver: driver() })).toBe(0);
    const [run] = (
      await listRuns(join(cwd, "probevia-results"), {}, { limit: 1 })
    ).runs;
    const results = await readFile(
      join(run?.dir ?? "", "results.json"),
      "utf8",
    );
    expect(resultsSchema.parse(JSON.parse(results)).tests[0]?.pools).toEqual([
      { pool: "phone", row: 1, values: { number: "1" } },
    ]);
    const report = await readFile(join(run?.dir ?? "", "report.html"), "utf8");
    expect(`${results}${report}${printed()}`).not.toContain("pa55word");
    output = [];
    expect(await cli(["run"], { driver: driver() })).toBe(4);
    expect(output.at(-1)).toBe(
      'pools/uat/phone.csv pool "phone" ใน environment "uat" มีแถวว่างไม่พอ ต้องใช้ 1 แถว เหลือ 0 แถว ขาดอีก 1 แถว',
    );
    expect(await cli(["pool", "list", "--env", "uat"])).toBe(0);
    expect(output.at(-1)).toBe("uat/phone  ว่าง 0  จอง 0  ใช้แล้ว 1");
    const release = ["pool", "release", "phone", "--run"];
    expect(await cli([...release, basename(run?.dir ?? "")])).toBe(0);
    expect(output.at(-1)).toBe('คืน 1 แถวใน pool "phone"');
    expect(await cli(["run"], { driver: driver() })).toBe(0);
  });

  it("explains what is wrong with a file, and needs a project", async () => {
    expect(await cli(["pool", "list"])).toBe(2);
    expect(output.at(-1)).toBe("ไม่พบ probevia.config.yaml");
    await addProject();
    await mkdir(join(cwd, "pools/dev"), { recursive: true });
    await writeFile(join(cwd, "pools/dev/phone.csv"), "a\n1,2\n");
    const config = ["--config", "probevia.config.yaml"];
    expect(await cli(["pool", "list", ...config])).toBe(0);
    expect(output.at(-1)).toBe(
      "pools/dev/phone.csv:2:1 จำนวนช่องไม่เท่ากับหัวตาราง",
    );
  });
});

it("prints how much of the mocks was used, and what was not", async () => {
  const many = Array.from({ length: 10 }, (_, number) => ({
    ...cartRoute,
    id: `get-${number}`,
    url: `/${number}`,
  }));
  const mockvia = await startMockvia({ routes: [loginRoute, ...many] });
  await writeFile(
    join(cwd, "probevia.config.yaml"),
    `version: 1\nname: x\nmockvia: { url: "${mockvia.url}", intercept: ["**/login"] }\n`,
  );
  await addTest("a", `name: a\n${open}`);
  await addTest("b", `name: b\n${open}`);
  const url = "https://example.com/login";
  const driver: Driver = {
    open: async ({ intercept }) => ({
      execute: async () => {
        await intercept?.handle({ method: "POST", url, headers: {} });
      },
      screenshot,
      close: async () => {},
    }),
  };
  expect(await cli(["run", "tests/a.probe.yaml"], { driver })).toBe(0);
  expect(printed()).toContain(
    "mock coverage 8% (ใช้ 1 จาก 12 ทาง) นับเฉพาะ test ที่ run รอบนี้",
  );
  expect(printed()).toContain(
    "ยังไม่มี test ที่ได้ 200 จาก POST /login (matcher right-password)",
  );
  expect(printed()).toContain("200 จาก GET /0 (default)");
  expect(printed()).toContain("และอีก 1 ทาง ดูใน report");
  await mockvia.close();
});
