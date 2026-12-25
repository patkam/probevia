import { mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const readJson = async (file: string) =>
  JSON.parse(await readFile(resolve(root, file), "utf8"));

let project: string;

beforeAll(async () => {
  project = await mkdtemp(join(tmpdir(), "probevia-package-"));
  await mkdir(join(project, "node_modules/@probevia"), { recursive: true });
  await symlink(root, join(project, "node_modules/@probevia/test"), "junction");
});

afterAll(() => rm(project, { recursive: true, force: true }));

function problemsIn(
  texts: Record<string, string>,
  options: ts.CompilerOptions,
): string[] {
  const files = new Map(
    Object.entries(texts).map(([name, text]) => [
      join(project, name).replaceAll("\\", "/"),
      text,
    ]),
  );
  const compilerOptions = {
    strict: true,
    noEmit: true,
    skipDefaultLibCheck: true,
    types: [],
    ...options,
  };
  const host = ts.createCompilerHost(compilerOptions);
  const { fileExists, getSourceFile } = host;
  host.fileExists = (name) => files.has(name) || fileExists(name);
  host.getSourceFile = (name, version, ...rest) => {
    const text = files.get(name);
    return text === undefined
      ? getSourceFile(name, version, ...rest)
      : ts.createSourceFile(name, text, version);
  };
  const program = ts.createProgram([...files.keys()], compilerOptions, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map(
      ({ file, messageText }) =>
        `${basename(file?.fileName ?? "")}: ${ts.flattenDiagnosticMessageText(messageText, "\n")}`,
    );
}

const header = 'import { test } from "@probevia/test";\n';

describe("the published package", () => {
  it("needs nothing that is only in this repository", async () => {
    const { dependencies } = await readJson("package.json");
    const allowed = new Set([...Object.keys(dependencies), "path", "url"]);
    for (const name of ["index.js", "index.d.ts"]) {
      const text = await readFile(resolve(root, "dist", name), "utf8");
      const imported = ts
        .preProcessFile(text)
        .importedFiles.map(({ fileName }) => fileName);
      expect(imported.filter((name) => !allowed.has(name))).toEqual([]);
    }
  });

  it("has the version of the command line, and can be published", async () => {
    const own = await readJson("package.json");
    expect(own.version).toBe((await readJson("../cli/package.json")).version);
    expect(own.private).toBeUndefined();
  });

  it.each([
    ["Node.js", ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
    ["a bundler", ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler],
  ])(
    "checks steps in a project set up for %s",
    (_name, module, moduleResolution) => {
      const options = { module, moduleResolution };
      const right = `${header}test("a", async (p) => { await p.goto("/"); await p.click({ text: "b" }, { timeout: "5s" }); });`;
      const wrong = `${header}test("a", async (p) => { await p.goto(1); });`;
      expect(
        problemsIn(
          { "right.probe.ts": right, "wrong.probe.ts": wrong },
          options,
        ),
      ).toEqual([expect.stringMatching(/^wrong\.probe\.ts: .*'string'/s)]);
    },
    60_000,
  );

  it("says how to run a test that was started without Probevia", async () => {
    const { test } = await import(
      pathToFileURL(resolve(root, "dist/index.js")).href
    );
    expect(() => test("a", () => {})).toThrow("probevia run");
  });
});
