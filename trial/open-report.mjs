import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const env = process.env,
  win = process.platform === "win32";
const exe = (dir, name) => join(dir ?? "", win ? `${name}.exe` : name);
const drivers = {
  chrome: [
    exe(env.CHROMEWEBDRIVER, "chromedriver"),
    ["--port=4501"],
    4501,
    {
      browserName: "chrome",
      "goog:chromeOptions": { args: ["--window-size=1280,900"] },
    },
  ],
  edge: [
    exe(env.EDGEWEBDRIVER, "msedgedriver"),
    ["--port=4502"],
    4502,
    { browserName: "MicrosoftEdge" },
  ],
  firefox: [
    exe(env.GECKOWEBDRIVER, "geckodriver"),
    ["--port", "4503"],
    4503,
    { browserName: "firefox" },
  ],
  ...(process.platform === "darwin"
    ? {
        safari: [
          "safaridriver",
          ["--port", "4504"],
          4504,
          { browserName: "safari" },
        ],
      }
    : {}),
};
const url = pathToFileURL(resolve("moved here/report.html")).href;
const root = resolve("moved here");
const types = {
  html: "text/html",
  js: "text/javascript",
  mp4: "video/mp4",
  png: "image/png",
};
createServer((req, res) => {
  const file = join(
    root,
    decodeURIComponent(new URL(req.url, "http://x").pathname),
  );
  let body;
  try {
    body = readFileSync(file);
  } catch {
    res.writeHead(404).end();
    return;
  }
  const type = types[file.split(".").at(-1)] ?? "application/octet-stream";
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
  if (!range) {
    res
      .writeHead(200, {
        "content-type": type,
        "accept-ranges": "bytes",
        "content-length": body.length,
      })
      .end(body);
    return;
  }
  const from = Number(range[1]),
    to = range[2]
      ? Math.min(Number(range[2]), body.length - 1)
      : body.length - 1;
  res
    .writeHead(206, {
      "content-type": type,
      "accept-ranges": "bytes",
      "content-length": to - from + 1,
      "content-range": `bytes ${from}-${to}/${body.length}`,
    })
    .end(body.subarray(from, to + 1));
}).listen(4600);
let bad = 0;
for (const [name, [bin, args, port, caps]] of Object.entries(drivers)) {
  const child = spawn(bin, args, { stdio: "ignore" });
  child.on("error", (e) => console.log(name, "driver", e.message));
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const { value } = await r.json();
    if (value?.error)
      throw new Error(`${value.error}: ${value.message?.slice(0, 300)}`);
    return value;
  };
  let s;
  try {
    for (let i = 0; ; i++) {
      try {
        await call("GET", "/status");
        break;
      } catch (e) {
        if (i > 40) throw e;
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    const v = await call("POST", "/session", {
      capabilities: { alwaysMatch: caps },
    });
    s = `/session/${v.sessionId}`;
    await call("POST", `${s}/url`, {
      url: name === "safari" ? "http://127.0.0.1:4600/report.html" : url,
    });
    await new Promise((r) => setTimeout(r, 1500));
    const js = (script) =>
      call("POST", `${s}/execute/sync`, { args: [], script });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const click = (text) =>
      js(
        `const b = [...document.querySelectorAll("button")].find(x => x.textContent.includes(${JSON.stringify(text)})); b.click(); return b.textContent;`,
      );
    const video = () =>
      js(
        `const v = document.querySelector("video"); return [v.currentTime, v.duration, v.readyState, v.error && v.error.message, v.videoWidth, v.currentSrc.split(".").at(-1)];`,
      );
    for (let i = 0; i < 20; i++) {
      if (await js(`return document.querySelectorAll("button").length;`)) break;
      await wait(500);
    }
    const first = await js(
      `return { at: location.href, ready: document.readyState, buttons: document.querySelectorAll("button").length, text: document.body.innerText.slice(0, 300), scripts: document.scripts.length };`,
    );
    console.log("FIRST", name, JSON.stringify(first));
    await click("ลงตะกร้า");
    await click("Video");
    await wait(2500);
    const opened = await video();
    const step = await click("4. click");
    await wait(1000);
    const jumped = await video();
    await js(
      `const v = document.querySelector("video"); v.muted = true; v.play().catch(e => window.playError = String(e));`,
    );
    await wait(2000);
    const played = await video();
    await click("Network");
    await wait(1000);
    const network = await js(`return document.body.innerText;`);
    await click("5. expect");
    await click("ภาพทีละ step");
    await wait(500);
    const images = await js(
      `return [...document.images].map(i => i.naturalWidth);`,
    );
    const ok =
      opened[2] >= 1 &&
      opened[5] === "mp4" &&
      played[0] > jumped[0] + 0.5 &&
      network.includes("409") &&
      images.some((w) => w > 0);
    if (!ok) bad++;
    console.log(
      `REPORT ${process.platform} ${name} ${v.capabilities.browserVersion} ${ok ? "OK" : "BAD"}`,
      JSON.stringify({
        step,
        opened,
        jumped,
        played,
        images,
        playError: await js("return window.playError || null"),
      }),
    );
  } catch (e) {
    bad++;
    console.log(`REPORT ${name} ERROR ${e.message}`);
  }
  if (s) await call("DELETE", s).catch(() => {});
  child.kill();
}
process.exit(bad ? 1 : 0);
