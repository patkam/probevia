import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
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
const results = "examples/demo-shop/probevia-results";
const run = readdirSync(results).sort().at(-1);
const url = pathToFileURL(resolve(results, run, "report.html")).href;
mkdirSync("trial-out", { recursive: true });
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
    await call("POST", `${s}/url`, { url });
    await new Promise((r) => setTimeout(r, 1500));
    const info = await call("POST", `${s}/execute/sync`, {
      args: [],
      script: `
      return { location: location.href, title: document.title, text: document.body.innerText,
        images: [...document.images].map(i => [i.complete, i.naturalWidth, i.getAttribute("src").slice(0, 60)]),
        loaded: performance.getEntriesByType("resource").map(r => r.name).filter(n => !n.startsWith("file:") && !n.startsWith("data:") && !n.startsWith("blob:")),
        width: [document.documentElement.scrollWidth, innerWidth], fonts: getComputedStyle(document.body).fontFamily };`,
    });
    writeFileSync(
      `trial-out/${process.platform}-${name}.png`,
      Buffer.from(await call("GET", `${s}/screenshot`), "base64"),
    );
    const ok =
      info.location.startsWith("file:") &&
      info.text.includes("สายชาร์จ") &&
      info.images.length > 0 &&
      info.images.every(([c, w]) => c && w > 0) &&
      info.loaded.length === 0;
    if (!ok) bad++;
    console.log(
      `REPORT ${name} ${v.capabilities.browserVersion} ${ok ? "OK" : "BAD"}`,
      JSON.stringify({ ...info, text: info.text.slice(0, 300) }),
    );
  } catch (e) {
    bad++;
    console.log(`REPORT ${name} ERROR ${e.message}`);
  }
  if (s) await call("DELETE", s).catch(() => {});
  child.kill();
}
process.exitCode = bad ? 1 : 0;
