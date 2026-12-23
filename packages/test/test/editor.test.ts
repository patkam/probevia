import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { stepNames } from "@probevia/schema";
import ts from "typescript";
import { expect, it } from "vitest";
import * as api from "../src/index.js";

const demo = resolve(import.meta.dirname, "../../../examples/demo-shop");
const file = resolve(demo, "tests/editor.probe.ts").replaceAll("\\", "/");

function editorWith(text: string) {
  const configFile = resolve(demo, "tsconfig.json");
  const { config } = ts.readConfigFile(configFile, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    dirname(configFile),
  );
  const contentOf = (name: string) =>
    name === file ? text : ts.sys.readFile(name);
  return ts.createLanguageService({
    getScriptFileNames: () => [file],
    getScriptVersion: () => "1",
    getScriptSnapshot: (name) => {
      const content = contentOf(name);
      return content === undefined
        ? undefined
        : ts.ScriptSnapshot.fromString(content);
    },
    getCurrentDirectory: () => demo,
    getCompilationSettings: () => options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: (name) => name === file || ts.sys.fileExists(name),
    readFile: contentOf,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  });
}

const cursor = "/*here*/";

function suggestionsIn(code: string): string[] {
  const text = `import { defineTest, test } from "@probevia/test";\n${code}`;
  const completions = editorWith(
    text.replace(cursor, ""),
  ).getCompletionsAtPosition(file, text.indexOf(cursor), {});
  return completions?.entries.map(({ name }) => name) ?? [];
}

it("offers every step after p.", () => {
  const names = suggestionsIn(`test("a", async (p) => { await p.${cursor} });`);
  expect(names).toEqual(expect.arrayContaining([...stepNames, "variables"]));
}, 30_000);

it("offers the fields of a step and of a test", () => {
  expect(
    suggestionsIn(`test("a", async (p) => { await p.click({ ${cursor} }); });`),
  ).toEqual(expect.arrayContaining(["role", "text", "testId", "fallback"]));
  expect(suggestionsIn(`defineTest({ name: "a", ${cursor} });`)).toEqual(
    expect.arrayContaining(["steps", "tags", "target", "browsers"]),
  );
}, 30_000);

it("marks a wrong value while typing", () => {
  const text = readFileSync(
    resolve(demo, "tests/prices.probe.ts"),
    "utf8",
  ).replace('role: "button"', "rol: 1");
  const [found] = editorWith(text).getSemanticDiagnostics(file);
  expect(ts.flattenDiagnosticMessageText(found?.messageText, "\n")).toContain(
    "'rol'",
  );
  expect(api.test).toBeTypeOf("function");
}, 30_000);
