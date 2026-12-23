import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { webDriver } from "@probevia/driver-web";
import { resultsSchema } from "@probevia/schema";
import { afterEach, beforeEach, expect, it } from "vitest";
import { execute } from "../src/index.js";

const testCount = 5;
const token = "tok3n-in-memory-only";

let server: Server;
let cwd: string;
let output: string[];
let logins: number;
let visits: number;
let expireAfterVisits: number;
let activeSession: string;

function page(member: boolean): string {
  const body = member
    ? '<h1>บัญชีของฉัน</h1><p id="tab"></p>'
    : '<form method="post" action="/login"><button>เข้าสู่ระบบ</button></form>';
  return `<!doctype html><meta charset="utf-8">${body}<script>
const tab = document.querySelector("#tab");
if (location.search === "?new") sessionStorage.setItem("tab", "จำได้");
if (tab) tab.textContent = sessionStorage.getItem("tab");
</script>`;
}

beforeEach(async () => {
  output = [];
  logins = 0;
  visits = 0;
  expireAfterVisits = Number.POSITIVE_INFINITY;
  activeSession = "";
  server = createServer((request, response) => {
    if (request.method === "POST") {
      logins += 1;
      activeSession = `${token}-${logins}`;
      response
        .writeHead(303, {
          location: "/account?new",
          "set-cookie": `member=${activeSession}; Path=/; HttpOnly`,
        })
        .end();
      return;
    }
    const cookie = `member=${activeSession}`;
    const member = activeSession !== "" && request.headers.cookie === cookie;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(page(member));
    if (request.url === "/orders") {
      visits += 1;
      if (visits === expireAfterVisits) activeSession = "";
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  cwd = await mkdtemp(join(tmpdir(), "probevia-session-"));
  await mkdir(join(cwd, "tests"));
  await mkdir(join(cwd, "flows"));
  await writeFile(
    join(cwd, "probevia.config.yaml"),
    `version: 1\nname: s\ntargets: { web: { baseUrl: "http://127.0.0.1:${port}" } }\nsettings: { timeout: 10s, browser: chromium }\n`,
  );
  await writeFile(
    join(cwd, "flows/login.flow.yaml"),
    'name: เข้าสู่ระบบ\nkeepSession: true\nsteps:\n  - goto: /login\n  - click: { role: button, name: "เข้าสู่ระบบ" }\n  - expect: { text: "บัญชีของฉัน" }\n',
  );
  for (let index = 1; index <= testCount; index += 1) {
    await writeFile(
      join(cwd, `tests/${index}.probe.yaml`),
      `name: test ${index}\nsteps:\n  - use: login\n  - goto: /orders\n  - expect: { css: "#tab", text: "จำได้" }\n`,
    );
  }
});

afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await rm(cwd, { recursive: true, force: true });
});

const runAll = (...flags: string[]) =>
  execute(["run", ...flags], {
    cwd,
    processEnv: {},
    interactive: false,
    write: (text) => output.push(text),
    out: (text) => output.push(text),
    err: (text) => output.push(text),
    ask: async () => undefined,
    driver: webDriver,
  });

async function writtenFiles(): Promise<string[]> {
  const entries = await readdir(cwd, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

async function sessionStates() {
  const file = (await writtenFiles()).find((path) =>
    path.endsWith("results.json"),
  );
  const results = resultsSchema.parse(
    JSON.parse(await readFile(file ?? "", "utf8")),
  );
  return results.tests.map(({ session }) => session?.state);
}

it("logs in once for five tests, and never writes the session", async () => {
  expect(await runAll(), output.join("\n")).toBe(0);
  expect(logins).toBe(1);
  expect(await sessionStates()).toEqual([
    "created",
    ...Array(testCount - 1).fill("reused"),
  ]);
  expect(output.join("\n")).toContain("- goto /login (ใช้ session เดิม)");
  for (const file of await writtenFiles()) {
    expect((await readFile(file)).includes(token), file).toBe(false);
  }
}, 60_000);

it("logs in for every test with --fresh-session", async () => {
  expect(await runAll("--fresh-session"), output.join("\n")).toBe(0);
  expect(logins).toBe(testCount);
}, 60_000);

it("goes on when the session expires in the middle of the run", async () => {
  expireAfterVisits = 2;
  expect(await runAll("--timeout", "2s"), output.join("\n")).toBe(0);
  expect(logins).toBe(2);
  expect(await sessionStates()).toEqual([
    "created",
    "reused",
    "renewed",
    "reused",
    "reused",
  ]);
  expect(output.join("\n")).toContain(
    "session เดิมของ login ใช้ไม่ได้แล้ว login ใหม่",
  );
}, 60_000);
