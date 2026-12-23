import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { prepareRun } from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: shop
targets: { web: { baseUrl: https://example.com } }
environments: { dev: { variables: { word: หูฟัง } } }
`;
const test = (name: string, rest = "") =>
  `name: ${name}\n${rest}steps:\n  - goto: /\n`;

async function shop(files: Record<string, string>) {
  return project({ "probevia.config.yaml": config, ...files });
}

describe("choosing tests", () => {
  const files = {
    "tests/a.probe.yaml": test("Search shop", "tags: [smoke, web]\n"),
    "tests/deep/b.probe.yaml": test("Search blog", "tags: [web]\n"),
    "tests/c.probe.yaml": test("Pay", "tags: [smoke]\n"),
    "tests/notes.yaml": "a: b\n",
  };
  const names = async (options: object) => {
    const cwd = await shop(files);
    const { tests } = await prepareRun({ cwd, ...options });
    return tests.map(({ name }) => name);
  };

  it("uses tests/ by default", async () => {
    expect(await names({})).toEqual(["Search shop", "Pay", "Search blog"]);
  });

  it("accepts a folder, one file, and a glob", async () => {
    expect(await names({ path: "tests/deep" })).toEqual(["Search blog"]);
    expect(await names({ path: "tests/c.probe.yaml" })).toEqual(["Pay"]);
    expect(await names({ path: "tests/*.yaml" })).toEqual([
      "Search shop",
      "Pay",
    ]);
  });

  it("combines tags and grep", async () => {
    expect(await names({ tags: ["smoke"] })).toEqual(["Search shop", "Pay"]);
    expect(await names({ tags: ["smoke"], grep: "search" })).toEqual([
      "Search shop",
    ]);
  });

  it("rejects a file that is not a test", async () => {
    const cwd = await shop(files);
    const [found] = await failure(() =>
      prepareRun({ cwd, path: "tests/notes.yaml" }),
    );
    expect(found?.message).toContain("ไม่ใช่ test file");
  });

  it("finds nothing without a tests folder", async () => {
    const cwd = await shop({});
    expect(await prepareRun({ cwd })).toMatchObject({ found: 0, tests: [] });
  });

  it("leaves out tests meant for another environment", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml": test("a", "env: [prod]\n"),
      "tests/b.probe.yaml": test("b", "env: [dev]\n"),
    });
    const prepared = await prepareRun({ cwd });
    expect(prepared.tests.map(({ name }) => name)).toEqual(["b"]);
    expect(prepared.excludedByEnvironment).toBe(1);
  });
});

describe("choosing browsers", () => {
  const files = {
    "tests/a.probe.yaml": test("a", "browsers: [webkit, chromium]\n"),
    "tests/b.probe.yaml": test("b"),
  };
  const chosen = async (overrides = {}) => {
    const prepared = await prepareRun({ cwd: await shop(files), overrides });
    expect(prepared).toMatchObject({ found: 2, selected: 2 });
    return prepared.tests.map(({ name, browser }) => `${name} ${browser}`);
  };

  it("runs a test once in each browser it lists", async () => {
    expect(await chosen()).toEqual(["a webkit", "a chromium", "b chromium"]);
  });

  it("lets --browser replace the list", async () => {
    expect(await chosen({ browser: "firefox" })).toEqual([
      "a firefox",
      "b firefox",
    ]);
  });

  it("uses the browser of this computer only when none is chosen", async () => {
    const plain = { "tests/a.probe.yaml": test("a") };
    const names = async (files: Record<string, string>) => {
      const cwd = await shop(files);
      const { tests } = await prepareRun({ cwd, defaultBrowser: "msedge" });
      return tests.map(({ browser }) => browser);
    };
    expect(await names(plain)).toEqual(["msedge"]);
    expect(
      await names({
        ...plain,
        "probevia.config.yaml":
          "version: 1\nname: shop\ntargets:\n  web: { baseUrl: https://shop.example.com }\nsettings: { browser: firefox }\n",
      }),
    ).toEqual(["firefox"]);
  });

  it("rejects a repeated or misspelled entry", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml": test("a", "browsers: [webkit, webkit]\n"),
      "tests/b.probe.yaml": test("b", "browser: webkit\n"),
      "tests/c.probe.yaml": test("c", "browsers: [safari]\n"),
    });
    const found = await failure(() => prepareRun({ cwd }));
    expect(found.map(({ line, message }) => [line, message])).toEqual([
      [2, '"browsers" มี browser ซ้ำกัน'],
      [2, 'field "browser" ไม่รู้จัก หมายถึง "browsers" ใช่ไหม'],
      [2, '"0" ต้องเป็น chrome, msedge, chromium, firefox, webkit'],
    ]);
  });
});

describe("filling in variables", () => {
  it("reads the test, the environment and .env", async () => {
    const cwd = await shop({
      ".env": "QA_PASSWORD=pa55word\n",
      "tests/a.probe.yaml": `name: a
variables: { count: 2, greeting: "hi \${env.QA_PASSWORD}" }
steps:
  - type: { into: { label: x }, text: "\${word} \${count} \${greeting} $\${raw}" }
  - select: { from: { label: x }, option: ["\${word}", b] }
`,
    });
    const { tests, project: context } = await prepareRun({ cwd });
    expect(tests[0]?.baseUrl).toBe("https://example.com");
    expect(tests[0]?.steps).toEqual([
      { type: { into: { label: "x" }, text: "หูฟัง 2 hi pa55word ${raw}" } },
      { select: { from: { label: "x" }, option: ["หูฟัง", "b"] } },
    ]);
    expect(context.secrets.mask("hi pa55word")).toBe("hi ••••");
  });

  it("accepts Thai names, from variables and from a shell step", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml": `name: a
variables: { ผลขั้นต่ำ: 3 }
steps:
  - goto: "/\${ผลขั้นต่ำ}"
  - shell: { run: x, saveAs: เลขที่สั่งซื้อ }
  - goto: "/\${เลขที่สั่งซื้อ}"
`,
      "tests/b.probe.yaml": "name: b\nsteps:\n  - goto: /${env.ชื่อ}\n",
    });
    const { tests } = await prepareRun({ cwd, path: "tests/a.probe.yaml" });
    expect(tests[0]?.steps[0]).toEqual({ goto: "/3" });
    expect(tests[0]?.steps[2]).toEqual({ goto: "/${เลขที่สั่งซื้อ}" });
    const [found] = await failure(() => prepareRun({ cwd }));
    expect(found?.message).toContain("เขียนไม่ถูกรูปแบบ");
  });

  it("lets a test override its environment", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml":
        "name: a\nvariables: { word: x }\nsteps:\n  - goto: /${word}\n",
    });
    const { tests } = await prepareRun({ cwd });
    expect(tests[0]?.steps).toEqual([{ goto: "/x" }]);
  });

  it("stops before the run when a value is missing", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - goto: /${wrod}\n  - goto: /${env.NOPE}\n  - goto: /${a b}\n",
    });
    const found = await failure(() => prepareRun({ cwd }));
    expect(found.map(({ line, message }) => [line, message])).toEqual([
      [3, 'variable "wrod" ไม่มีค่า หมายถึง "word" ใช่ไหม'],
      [4, expect.stringContaining("ไม่พบค่าของ env.NOPE")],
      [5, 'variable "${a b}" เขียนไม่ถูกรูปแบบ'],
    ]);
  });

  it("allows a value saved by an earlier shell step only", async () => {
    const shell = "  - shell: { run: x, saveAs: id }\n";
    const use = "  - goto: /${id}\n";
    const after = await shop({
      "tests/a.probe.yaml": `name: a\nsteps:\n${shell}${use}`,
    });
    const { tests } = await prepareRun({ cwd: after });
    expect(tests[0]?.steps[1]).toEqual({ goto: "/${id}" });
    const before = await shop({
      "tests/a.probe.yaml": `name: a\nsteps:\n${use}${shell}`,
    });
    expect(await failure(() => prepareRun({ cwd: before }))).toHaveLength(1);
  });
});

describe("choosing the target", () => {
  it("rejects a name that is not in the config", async () => {
    const cwd = await shop({
      "tests/a.probe.yaml": test("a", "target: wbe\n"),
    });
    const [found] = await failure(() => prepareRun({ cwd }));
    expect(found).toMatchObject({ line: 2, column: 9 });
    expect(found?.message).toContain("ที่มีคือ web");
  });

  it("needs a full URL when there is no target", async () => {
    const cwd = await project({
      "tests/a.probe.yaml":
        "name: a\nsteps:\n  - goto: https://example.com\n  - goto: /x\n",
      "tests/b.probe.yaml": test("b", "target: web\n"),
    });
    const found = await failure(() => prepareRun({ cwd }));
    expect(found.map(({ line }) => line)).toEqual([4, 2]);
    expect(found[1]?.message).toContain("ที่มีคือ ยังไม่มี");
  });
});

it("reports mistakes from every file", async () => {
  const cwd = await shop({
    "tests/a.probe.yaml": "name: a\n",
    "tests/b.probe.yaml": "name: b\n",
  });
  const found = await failure(() => prepareRun({ cwd }));
  expect(found.map(({ file }) => file)).toEqual([
    join(cwd, "tests/a.probe.yaml"),
    join(cwd, "tests/b.probe.yaml"),
  ]);
});

it("prepares every example in dev and staging", async () => {
  const cwd = resolve(import.meta.dirname, "../../../examples/shop");
  const processEnv = { QA_EMAIL: "qa@example.com", QA_PASSWORD: "pa55word" };
  const dev = await prepareRun({ cwd, processEnv });
  const staging = await prepareRun({ cwd, processEnv, envName: "staging" });
  expect(dev).toMatchObject({ selected: 4, tests: { length: 5 } });
  expect(staging).toMatchObject({ selected: 3, tests: { length: 4 } });
  const search = (run: typeof dev) =>
    run.tests.find(({ name }) => name === "ค้นหาสินค้า")?.baseUrl;
  expect(search(dev)).toBe("https://dev.shop.example.com");
  expect(search(staging)).toBe("https://staging.shop.example.com");
  expect(dev.project.secrets.mask("pa55word")).toBe("••••");
});

describe("steps that are turned off", () => {
  const withSteps = (steps: string) =>
    shop({ "tests/a.probe.yaml": `name: a\nsteps:\n${steps}` });

  it("leaves them out of the run, whatever they say", async () => {
    const cwd = await withSteps(
      '  - goto: /\n  - click: { text: "${gone}" }\n    enabled: false\n  - wait: 1s\n    enabled: true\n',
    );
    const { tests } = await prepareRun({ cwd });
    expect(tests[0]?.steps).toEqual([
      { goto: "/" },
      { wait: "1s", enabled: true },
    ]);
  });

  it("does not pass a test that has nothing left to run", async () => {
    const cwd = await withSteps("  - goto: /\n    enabled: false\n");
    const [problem] = await failure(() => prepareRun({ cwd }));
    expect(problem).toMatchObject({
      message: "ทุก step ใน test นี้ถูกปิดไว้",
      line: 3,
    });
  });
});

describe("tests with a table of data", () => {
  const search = (data: string, rest = "") =>
    `name: Search\ndata: ${data}\n${rest}steps:\n  - goto: /?q=\${word}&n=\${count}\n`;
  const withTable = (table: string, content = search("data/words.csv")) =>
    shop({ "tests/a.probe.yaml": content, "data/words.csv": table });

  it("prepares one test per row and browser", async () => {
    const cwd = await withTable(
      "word,count\nหูฟัง,2\n${word}+,${env.COUNT}\n",
      search(
        "{ file: data/words.csv }",
        "variables: { count: 9 }\nbrowsers: [chromium, firefox]\n",
      ),
    );
    const { tests, found, selected } = await prepareRun({
      cwd,
      processEnv: { COUNT: "7" },
    });
    expect({ found, selected }).toEqual({ found: 1, selected: 1 });
    expect(
      tests.map(({ browser, row, steps }) => [browser, row?.number, steps]),
    ).toEqual([
      ["chromium", 1, [{ goto: "/?q=หูฟัง&n=2" }]],
      ["firefox", 1, [{ goto: "/?q=หูฟัง&n=2" }]],
      ["chromium", 2, [{ goto: "/?q=หูฟัง+&n=7" }]],
      ["firefox", 2, [{ goto: "/?q=หูฟัง+&n=7" }]],
    ]);
    expect(tests[0]?.row).toEqual({
      number: 1,
      label: "หูฟัง",
      file: join(cwd, "data/words.csv"),
      line: 2,
    });
  });

  it("gives the row to tests in TypeScript", async () => {
    const cwd = await shop({
      "tests/a.probe.ts": `import { test } from "@probevia/test";
test("one", { data: "data/words.csv" }, async () => {});
`,
      "data/words.csv": "word\na\nb\n",
    });
    const { tests } = await prepareRun({ cwd });
    expect(tests.map(({ script }) => script?.variables.word)).toEqual([
      "a",
      "b",
    ]);
  });

  it("hides values of columns that are named as secrets", async () => {
    const cwd = await withTable("word,count,password\na,1,hunter22\n");
    const { project: context } = await prepareRun({ cwd });
    expect(context.secrets.mask("hunter22")).toBe("••••");
  });

  it("points at the table, the row or the test", async () => {
    const problemOf = async (table: string, content?: string) => {
      const cwd = await withTable(table, content);
      const found = await failure(() => prepareRun({ cwd }));
      expect(found).toHaveLength(1);
      return found[0];
    };
    expect(await problemOf("word,cuont\na,1\nb,2\n")).toMatchObject({
      message: expect.stringContaining('หมายถึง "cuont"'),
      line: 4,
    });
    expect(await problemOf("word,count\na,${env.NOPE}\n")).toMatchObject({
      file: expect.stringContaining("words.csv"),
      line: 2,
    });
    expect(await problemOf("word,count\n")).toMatchObject({
      message: expect.stringContaining("อย่างน้อย 1 แถว"),
      line: 2,
    });
    expect(
      await problemOf("word,count\n", search("data/no.csv")),
    ).toMatchObject({
      message: expect.stringContaining("ไม่พบไฟล์"),
      line: 2,
    });
    expect(await problemOf("a b\n1\n")).toMatchObject({
      file: expect.stringContaining("words.csv"),
      line: 1,
    });
  });
});
