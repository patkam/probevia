import { constants } from "node:os";
import { join } from "node:path";
import {
  downloadBrowser,
  isBrowserInstalled,
  webDriver,
} from "@probevia/driver-web";
import manifest from "../package.json" with { type: "json" };
import { createHandlers } from "./handlers.js";
import { startServer } from "./server.js";

const { PROBEVIA_ENGINE_TOKEN: token = "", ...processEnv } = process.env;
delete process.env.PROBEVIA_ENGINE_TOKEN;

for (const signal of ["SIGTERM", "SIGHUP", "SIGINT"] as const) {
  process.once(signal, () => process.exit(128 + constants.signals[signal]));
}

for (const event of ["data", "end", "error"] as const) {
  process.stdin.once(event, () => process.exit(0));
}

const { port } = await startServer(token, (send, files) =>
  createHandlers(
    {
      version: manifest.version,
      driver: webDriver,
      processEnv,
      isBrowserInstalled,
      downloadBrowser,
      cli: [process.execPath, join(import.meta.dirname, "cli.mjs")],
    },
    send,
    files,
  ),
);

console.log(JSON.stringify({ port }));
