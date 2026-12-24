import { mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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

function problemsIn(text: string, options: ts.CompilerOptions): string[] {
  const file = join(project, "a.probe.ts").replaceAll("\\", "/");
  const compilerOptions = { strict: true, noEmit: true, types: [], ...options };
  const host = ts.createCompilerHost(compilerOptions);
  const { fileExists, getSourceFile } = host;
  host.fileExists = (name) => name === file || fileExists(name);
  host.getSourceFile = (name, version, ...rest) =>
    name === file
      ? ts.createSourceFile(name, text, version)
      : getSourceFile(name, version, ...rest);
  const program = ts.createProgram([file], compilerOptions, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, "\n"),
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
      expect(problemsIn(right, options)).toEqual([]);
      const wrong = `${header}test("a", async (p) => { await p.goto(1); });`;
      expect(problemsIn(wrong, options)).toEqual([
        expect.stringContaining("'string'"),
      ]);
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
