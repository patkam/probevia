import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { basename, join } from "node:path";
import { Worker } from "node:worker_threads";

const port = 4180;
const announce = join(import.meta.dirname, "../../scripts/announce-update.mjs");

export async function startUpdateServer(system, installer, signature) {
  const announcement = execFileSync(process.execPath, [
    announce,
    system,
    signature,
    `http://127.0.0.1:${port}/${basename(installer)}`,
  ]).toString();
  const server = new Worker(new URL("update-server.mjs", import.meta.url), {
    workerData: { announcement, installer, port },
  });
  await once(server, "message");
  return {
    async serveGenuine() {
      server.postMessage("serve genuine");
      await once(server, "message");
    },
  };
}
