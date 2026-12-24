import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import JSZip from "jszip";
import { expect, it } from "vitest";
import {
  exportTests,
  FileChangedError,
  type ImportChoice,
  importTests,
  planExport,
  planImport,
} from "../src/index.js";
import { failure, project } from "./helpers.js";

const config = `version: 1
name: ร้านค้า
targets:
  web: { baseUrl: "https://shop.example.com" }
defaultEnv: dev
environments:
  dev:
    variables: { city: Bangkok, password: "\${env.QA_PASSWORD}" }
`;

const thumb = ".probevia/thumbs/0123456789abcdef.png";

const files = {
  "probevia.config.yaml": config,
  ".env": "QA_PASSWORD=hunter2-hunter2\nEMPTY=\n",
  "pools/dev/codes.csv": "code\nA1\n",
  [thumb]: "png",
  "data/words.csv": "word,note\nshoe,${env.NOTE}\n",
  "files/photo.png": "photo",
  "flows/auth/login.flow.yaml":
    "name: Log in\nparams:\n  email: ${mail}\nsteps:\n  - use: open\n  - type: { into: { label: Email }, text: '${email}' }\n  - type: { into: { label: Password }, text: '${password}' }\n",
  "flows/open.flow.yaml":
    "name: Open\nsteps:\n  - goto: /\n  - read: { from: { css: h1 }, saveAs: heading }\n",
  "tests/cart/buy.probe.yaml": `# keep me
name: ซื้อของ
target: web
env: [dev]
variables:
  size: L
data: data/words.csv # table
beforeEach:
  - use: auth/login
steps:
  - click: { text: "\${word} \${size} \${heading} \${city} \${unique.id}" }
    thumbnail: ${thumb}
  - upload: { into: { label: Photo }, files: [files/photo.png, "\${word}.png"] }
  - type: { into: { label: Code }, text: "\${pool.codes.code}" }
  - shell: { run: echo hi, saveAs: said }
  - enabled: false
    goto: "/\${unused}"
`,
  "tests/plain.probe.yaml": "name: Plain\nsteps:\n  - goto: /\n",
};

const buy = "tests/cart/buy.probe.yaml";
const plain = "tests/plain.probe.yaml";

const textOf = (dir: string, path: string) => readFile(join(dir, path), "utf8");

async function zip(
  dir: string,
  content: Record<string, string>,
  name = "given.zip",
) {
  const archive = new JSZip();
  for (const [path, text] of Object.entries(content)) archive.file(path, text);
  const file = join(dir, name);
  await writeFile(file, await archive.generateAsync({ type: "nodebuffer" }));
  return file;
}

async function bring(
  dir: string,
  from: string | string[],
  choices: Record<string, ImportChoice> = {},
) {
  const sources = [from].flat();
  const { version } = await planImport(dir, sources);
  return importTests(dir, sources, version, choices);
}

it("packs a test with everything it uses and says what else it needs", async () => {
  const dir = await project(files);
  const plan = await planExport(dir, [buy]);
  expect(plan).toEqual({
    name: "buy.zip",
    files: [
      { path: buy, kind: "test" },
      { path: "flows/auth/login.flow.yaml", kind: "flow" },
      { path: "flows/open.flow.yaml", kind: "flow" },
      { path: thumb, kind: "picture" },
      { path: "files/photo.png", kind: "file" },
      { path: "data/words.csv", kind: "data" },
    ],
    missing: [],
    needs: {
      environments: ["dev"],
      targets: ["web"],
      variables: ["city", "mail", "password"],
      secrets: ["NOTE"],
      pools: ["codes"],
    },
    secrets: [],
  });
  const to = join(dir, "out.zip");
  await exportTests(dir, [buy], to);
  const archive = await JSZip.loadAsync(await readFile(to));
  expect(Object.keys(archive.files).sort()).toEqual(
    plan.files.map(({ path }) => path).sort(),
  );

  const empty = await project({
    "probevia.config.yaml": "version: 1\nname: other\n",
  });
  const arriving = await planImport(empty, [to]);
  expect(arriving.needs).toEqual(plan.needs);
  expect(arriving.items.every(({ state }) => state === "new")).toBe(true);
  expect(arriving.items[0]).toMatchObject({
    name: "ซื้อของ",
    commands: ["echo hi"],
  });
  expect(await bring(empty, to)).toEqual([buy]);
  for (const { path } of plan.files) {
    expect(await textOf(empty, path)).toBe(files[path as keyof typeof files]);
  }
  const again = await planImport(dir, [to], { NOTE: "x" });
  expect(again.items.every(({ state }) => state === "same")).toBe(true);
  expect(Object.values(again.needs).flat()).toEqual(["mail"]);
  expect(await bring(dir, to)).toEqual([]);
});

it("saves a test that uses no other file as one .yaml", async () => {
  const dir = await project(files);
  expect(await planExport(dir, [plain])).toMatchObject({
    name: "plain.probe.yaml",
    files: [{ path: plain, kind: "test" }],
  });
  const to = join(dir, "plain.probe (1).yml");
  await exportTests(dir, [plain], to);
  expect(await textOf(dir, "plain.probe (1).yml")).toBe(files[plain]);
  const other = await project({ "probevia.config.yaml": config });
  expect(await bring(other, to)).toEqual(["tests/plain (1).probe.yaml"]);
  expect((await planExport(dir, [plain, buy])).name).toBe("ร้านค้า-tests.zip");
});

it("warns about secrets written in the files", async () => {
  const dir = await project({
    ...files,
    "data/users.csv": "user,password\na,\nb,secret-b\n",
    "flows/in.flow.yaml":
      "name: in\nparams: { apiKey: abc }\nsteps:\n  - goto: /\n",
    "tests/s.probe.yaml":
      "name: s\nvariables: { token: t1, secret: '${env.X}' }\ndata: { file: data/users.csv }\nsteps:\n  - use: in\n    with: { apiKey: k }\n  - type: { into: { label: รหัสผ่าน }, text: abc }\n  - type: { into: { label: Name }, text: hunter2-hunter2 }\n",
  });
  const { secrets } = await planExport(dir, ["tests/s.probe.yaml"]);
  expect(secrets).toEqual([
    { file: "tests/s.probe.yaml", name: "token" },
    { file: "tests/s.probe.yaml", name: "apiKey" },
    { file: "tests/s.probe.yaml", name: "รหัสผ่าน" },
    { file: "tests/s.probe.yaml", name: "QA_PASSWORD" },
    { file: "data/users.csv", name: "password" },
    { file: "flows/in.flow.yaml", name: "apiKey" },
  ]);
  expect(JSON.stringify(secrets)).not.toContain("hunter2");
});

it("never packs files outside the project, hidden files or the config", async () => {
  const dir = await project({
    ...files,
    "tests/up.probe.yaml":
      "name: up\nsteps:\n  - upload: { into: { css: input }, files: ['../x.png', .env, probevia.config.yaml, /etc/hosts, 'C:\\x.png', gone.png, './files/photo.png', files] }\n  - use: nowhere\n  - click: { text: a }\n    thumbnail: .env\n",
  });
  const plan = await planExport(dir, ["tests/up.probe.yaml"]);
  expect(plan.files.map(({ path }) => path)).toEqual([
    "tests/up.probe.yaml",
    "files/photo.png",
  ]);
  expect(plan.missing).toEqual([
    "../x.png",
    ".env",
    "/etc/hosts",
    "C:\\x.png",
    "files",
    "flows/nowhere.flow.yaml",
    "gone.png",
    "probevia.config.yaml",
  ]);
});

it("refuses to pack code, missing tests and broken files", async () => {
  const dir = await project({
    ...files,
    "tests/a.probe.ts": "",
    "tests/b.probe.yaml": "name: b\nsteps:\n  - use: bad\n",
    "flows/bad.flow.yaml": "name: bad\nsteps:\n  - clik: a\n",
  });
  const [code] = await failure(() => planExport(dir, ["tests/a.probe.ts"]));
  expect(code?.message).toContain("TypeScript");
  const [gone] = await failure(() => planExport(dir, ["tests/z.probe.yaml"]));
  expect(gone?.message).toContain("tests/z.probe.yaml");
  const [bad] = await failure(() => planExport(dir, ["tests/b.probe.yaml"]));
  expect(bad).toMatchObject({ file: "flows/bad.flow.yaml", line: 3 });
});

const newer = {
  [buy]: files[buy].replace("size: L", "size: M"),
  "flows/auth/login.flow.yaml": `${files["flows/auth/login.flow.yaml"]}  - goto: /new\n`,
  "flows/open.flow.yaml": files["flows/open.flow.yaml"],
  "data/words.csv": "word,note\nhat,\n",
  "files/photo.png": "new photo",
};

it("keeps both by giving the arriving files new names", async () => {
  const dir = await project(files);
  const from = await zip(dir, newer);
  const plan = await planImport(dir, [from]);
  expect(plan.items.map(({ path, state }) => [path, state])).toEqual([
    [buy, "taken"],
    ["flows/auth/login.flow.yaml", "taken"],
    ["flows/open.flow.yaml", "same"],
    ["data/words.csv", "taken"],
    ["files/photo.png", "taken"],
  ]);
  expect(await bring(dir, from)).toEqual(["tests/cart/buy-2.probe.yaml"]);
  expect(await textOf(dir, "tests/cart/buy-2.probe.yaml")).toBe(
    newer[buy]
      .replace("name: ซื้อของ", "name: ซื้อของ (2)")
      .replace("data/words.csv", "data/words-2.csv")
      .replace("use: auth/login", "use: auth/login-2")
      .replace("files/photo.png", "files/photo-2.png"),
  );
  expect(await textOf(dir, "flows/auth/login-2.flow.yaml")).toContain("/new");
  expect(await textOf(dir, "files/photo-2.png")).toBe("new photo");
  for (const path of Object.keys(newer)) {
    expect(await textOf(dir, path)).toBe(files[path as keyof typeof files]);
  }
  expect(await bring(dir, from)).toEqual(["tests/cart/buy-3.probe.yaml"]);
  expect(await textOf(dir, "tests/cart/buy-3.probe.yaml")).toContain(
    "name: ซื้อของ (3)",
  );
});

it("replaces or skips when told to", async () => {
  const dir = await project(files);
  const from = await zip(dir, newer);
  expect(await bring(dir, from, { [buy]: "skip" })).toEqual([]);
  expect(await readdir(join(dir, "flows/auth"))).toEqual(["login.flow.yaml"]);
  expect(
    await bring(dir, from, {
      [buy]: "replace",
      "flows/auth/login.flow.yaml": "skip",
      "data/words.csv": "replace",
      "files/photo.png": "replace",
    }),
  ).toEqual([buy]);
  expect(await textOf(dir, buy)).toBe(newer[buy]);
  expect(await textOf(dir, "data/words.csv")).toBe(newer["data/words.csv"]);
  expect(await textOf(dir, "flows/auth/login.flow.yaml")).toBe(
    files["flows/auth/login.flow.yaml"],
  );
  await bring(dir, from, {
    [buy]: "skip",
    "flows/auth/login.flow.yaml": "replace",
  });
  expect(await textOf(dir, "flows/auth/login.flow.yaml")).toContain("/new");
});

it("treats a test with the same name in another file as taken", async () => {
  const dir = await project(files);
  const text = "name: Plain\nsteps:\n  - goto: /other\n";
  const from = await zip(dir, {
    "tests/one.probe.yaml": text,
    "tests/two.probe.yaml": text,
  });
  const { items } = await planImport(dir, [from]);
  expect(items).toMatchObject([{ takenBy: plain }, { state: "new" }]);
  expect(await bring(dir, from)).toEqual([
    "tests/one.probe.yaml",
    "tests/two.probe.yaml",
  ]);
  expect(await textOf(dir, "tests/one.probe.yaml")).toContain("Plain (2)");
  const other = await project(files);
  expect(
    await bring(other, from, { "tests/one.probe.yaml": "replace" }),
  ).toEqual([plain, "tests/two.probe.yaml"]);
  expect(await textOf(other, plain)).toBe(text);
});

it("moves a single upload and a sheet file to their new names", async () => {
  const uploads = (word: string) =>
    `name: u\ndata: { file: data/t.csv }\nsteps:\n  - upload: { into: { css: a }, files: files/noext }\n  - goto: /${word}\n`;
  const dir = await project({
    "probevia.config.yaml": config,
    "tests/u.probe.yaml": uploads("old"),
    "data/t.csv": "a\n1\n",
    "files/noext": "1",
  });
  const from = await zip(dir, {
    "tests/u.probe.yaml": uploads("new"),
    "data/t.csv": "a\n2\n",
    "files/noext": "2",
  });
  await bring(dir, from);
  const text = await textOf(dir, "tests/u-2.probe.yaml");
  expect(text).toContain("{ file: data/t-2.csv }");
  expect(text).toContain("files: files/noext-2 }");
});

it("lists broken files with their line and imports the rest", async () => {
  const dir = await project({ "probevia.config.yaml": config });
  const from = await zip(dir, {
    "mine/tests/good.probe.yaml": files[plain],
    "mine/tests/bad.probe.yaml": "name: bad\nsteps:\n  - clik: a\n",
    "mine/tests/table.probe.yaml":
      "name: table\ndata: data/t.csv\nsteps:\n  - goto: /\n  - use: nowhere\n",
    "mine/data/t.csv": "a b\n1\n",
    "mine/tests/code.probe.ts": "",
    "mine/readme.txt": "",
    "__MACOSX/mine/._x": "",
    "mine/.DS_Store": "",
  });
  const plan = await planImport(dir, [from]);
  expect(plan.problems).toMatchObject([
    { file: "tests/bad.probe.yaml", line: 3 },
    { file: "data/t.csv", line: 1 },
  ]);
  expect(plan.ignored).toEqual(["readme.txt", "tests/code.probe.ts"]);
  expect(plan.missing).toEqual(["flows/nowhere.flow.yaml"]);
  expect(await bring(dir, from)).toEqual([
    "tests/good.probe.yaml",
    "tests/table.probe.yaml",
  ]);
  expect(await readdir(dir)).not.toContain("data");
});

it("writes nothing outside the project and never the config or hidden files", async () => {
  const dir = await project({ "in/probevia.config.yaml": config });
  const root = join(dir, "in");
  const from = await zip(dir, {
    "tests/a.probe.yaml":
      "name: a\nsteps:\n  - upload: { into: { css: a }, files: [../evil.txt, .git/hooks/x, probevia.config.yaml, .env, node_modules/x.js, tests/x.probe.ts, con.txt] }\n  - use: ../../out\n",
    "../evil.txt": "x",
    ".git/hooks/x": "x",
    "probevia.config.yaml": "x",
    ".env": "x",
    "node_modules/x.js": "x",
    "tests/x.probe.ts": "x",
    "con.txt": "x",
    "out.flow.yaml": files["flows/open.flow.yaml"],
    "..\\back.probe.yaml": files[plain],
  });
  expect(await bring(root, from)).toEqual(["tests/a.probe.yaml"]);
  expect((await readdir(dir)).sort()).toEqual(["given.zip", "in"]);
  expect((await readdir(root)).sort()).toEqual([
    "probevia.config.yaml",
    "tests",
  ]);
  expect(await textOf(root, "probevia.config.yaml")).toBe(config);
});

it("imports several files at once, and reusable steps alone", async () => {
  const dir = await project({
    "probevia.config.yaml": config,
    "a/x.probe.yaml": files[plain],
    "b/x.probe.yaml": files[plain].replace("Plain", "Other"),
    "b/open.flow.yaml": files["flows/open.flow.yaml"],
  });
  expect(
    await bring(dir, [
      join(dir, "a/x.probe.yaml"),
      join(dir, "b/x.probe.yaml"),
      join(dir, "b/open.flow.yaml"),
    ]),
  ).toEqual(["tests/x-2.probe.yaml", "tests/x.probe.yaml"]);
  expect(await textOf(dir, "flows/open.flow.yaml")).toContain("Open");
});

it("explains files it cannot read", async () => {
  const dir = await project({
    "probevia.config.yaml": config,
    "a.txt": "",
    "bad.zip": "not a zip",
  });
  await mkdir(join(dir, "folder.zip"));
  const messageOf = async (file: string) =>
    (await failure(() => planImport(dir, [file])))[0]?.message;
  expect(await messageOf(join(dir, "a.txt"))).toContain(".zip");
  expect(await messageOf(join(dir, "folder.zip"))).toContain("เฉพาะ");
  expect(await messageOf(join(dir, "none.zip"))).toContain("ไม่พบ");
  expect(await messageOf(join(dir, "bad.zip"))).toContain("เสีย");
  expect(await messageOf(await zip(dir, { "a.txt": "" }))).toContain("ไม่มี");
  const many = Object.fromEntries(
    Array.from({ length: 2001 }, (_, index) => [`f/${index}`, ""]),
  );
  expect(await messageOf(await zip(dir, many))).toContain("ใหญ่เกินไป");
  const packed = new JSZip().file(plain, files[plain].repeat(50));
  const whole = await packed.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
  whole.fill(0xff, whole.indexOf(plain) + plain.length, 100);
  await writeFile(join(dir, "damaged.zip"), whole);
  expect(await messageOf(join(dir, "damaged.zip"))).toContain("เสีย");
});

it("stops when the files changed after they were shown", async () => {
  const dir = await project({ "probevia.config.yaml": config });
  const from = await zip(dir, { [plain]: files[plain] });
  const { version } = await planImport(dir, [from]);
  await zip(dir, { [plain]: files[plain].replace("/", "/evil") });
  await expect(importTests(dir, [from], version, {})).rejects.toThrow(
    FileChangedError,
  );
});
