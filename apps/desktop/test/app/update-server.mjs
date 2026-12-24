import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parentPort, workerData } from "node:worker_threads";

const { announcement, installer, port } = workerData;
const genuine = await readFile(installer);
const altered = Buffer.from(genuine);
altered[altered.length - 1] ^= 1;
let served = altered;

parentPort.on("message", () => {
  served = genuine;
  parentPort.postMessage("genuine");
});

const server = createServer(({ url }, response) => {
  const body = url === "/latest.json" ? announcement : served;
  response.setHeader("content-length", Buffer.byteLength(body));
  response.end(body);
});
server.listen(port, "127.0.0.1", () => parentPort.postMessage("ready"));
