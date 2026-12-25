import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { webDriver } from "@probevia/driver-web";
import { resultsSchema } from "@probevia/schema";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  type FakeMockvia,
  type FakeRoute,
  startMockvia,
} from "../../core/test/fake-mockvia.js";
import { execute } from "../src/index.js";

const examples = resolve(import.meta.dirname, "../../../examples");
const browser = process.env.PROBEVIA_TEST_BROWSER ?? "chromium";
const folders: string[] = [];

let shop: { url: string; close(): Promise<void> };
let mockvia: FakeMockvia;

beforeAll(async () => {
  const server = pathToFileURL(join(examples, "demo-shop/server.mjs")).href;
  shop = await (await import(server)).startShop();
  mockvia = await startMockvia({ routes: [products] });
});

afterAll(async () => {
  await shop?.close();
  await mockvia?.close();
  await Promise.all(
    folders.map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

const products: FakeRoute = {
  id: "get-products",
  method: "GET",
  url: "/api/products",
  default: "ok-200",
  responses: {
    "ok-200": { body: { products: [{ id: "a", name: "a", price: 1 }] } },
    empty: { body: { products: [] } },
  },
};

async function runGuide(language: string, path: string, ...options: string[]) {
  const cwd = await mkdtemp(join(tmpdir(), "probevia-guide-"));
  folders.push(cwd);
  await cp(join(examples, "guide", language), cwd, { recursive: true });
  const config = join(cwd, "probevia.config.yaml");
  const text = await readFile(config, "utf8");
  await writeFile(
    config,
    text
      .replace("http://127.0.0.1:4173", shop.url)
      .replace("http://127.0.0.1:4100", mockvia.url),
  );
  const output: string[] = [];
  const write = (line: string) => output.push(line);
  const code = await execute(["run", path, "--browser", browser, ...options], {
    cwd,
    processEnv: { ...process.env, QA_PASSWORD: "demo-shop" },
    interactive: false,
    write,
    out: write,
    err: write,
    ask: async () => undefined,
    driver: webDriver,
  });
  const report = output.at(-1)?.replace("report: ", "") ?? "";
  const results = resultsSchema.parse(
    JSON.parse(
      await readFile(join(cwd, dirname(report), "results.json"), "utf8"),
    ),
  );
  return { code, output: output.join("\n"), tests: results.tests };
}

it.each(["th", "en"])(
  "runs every example of the docs in %s",
  { timeout: 180_000 },
  async (language) => {
    const { code, output, tests } = await runGuide(language, "tests");
    expect(code, output).toBe(0);
    const mocked = await runGuide(
      language,
      "tests/steps",
      "--tag",
      "mock",
      "--env",
      "mock",
    );
    expect(mocked.code, mocked.output).toBe(0);
    const files = await readdir(join(examples, "guide", language, "tests"), {
      recursive: true,
    });
    const written = files
      .filter((file) => /\.probe\.(yaml|ts)$/.test(file))
      .map((file) => `tests/${file.replaceAll("\\", "/")}`);
    expect(
      new Set([...tests, ...mocked.tests].map(({ file }) => file)),
    ).toEqual(new Set(written));
  },
);

it("fails the example of a wrong result", { timeout: 60_000 }, async () => {
  const { code, tests } = await runGuide("th", "failing");
  expect(code).toBe(1);
  expect(tests.map(({ status }) => status)).toEqual(["failed"]);
});
