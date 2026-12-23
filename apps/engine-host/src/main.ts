import { constants } from "node:os";
import {
  installBrowsers,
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

process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
process.stdin.resume();

const { port } = await startServer(token, (send) =>
  createHandlers(
    {
      version: manifest.version,
      driver: webDriver,
      processEnv,
      isBrowserInstalled,
      installBrowsers: (browsers) => installBrowsers(browsers),
    },
    send,
  ),
);

console.log(JSON.stringify({ port }));
