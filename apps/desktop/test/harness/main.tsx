import type { Platform } from "../../src/app/platform.js";
import { startApp } from "../../src/app/start.js";
import "../../src/styles.css";

const params = new URLSearchParams(location.search);
const stateKey = "state";

const platform: Platform = {
  connectEngine: async () => ({
    port: Number(params.get("port")),
    token: params.get("token") ?? "",
  }),
  loadState: async () => JSON.parse(localStorage.getItem(stateKey) ?? "null"),
  saveState: async (state) => {
    localStorage.setItem(stateKey, JSON.stringify(state));
  },
  pickFolder: async () => params.get("folder") ?? undefined,
  pickCsvFile: async () => params.get("csv") ?? undefined,
  pickTestFiles: async () => params.getAll("import"),
  onFileDrop: () => () => undefined,
  pickSaveFile: async (name) => `/tmp/${name}`,
  showInFolder: async () => undefined,
  openReport: async () => undefined,
  readMockviaToken: async () => null,
  saveMockviaToken: async () => undefined,
  deleteMockviaToken: async () => undefined,
  setTheme: async () => undefined,
  setTitle: async (title) => {
    document.title = title;
  },
  appVersion: async () => ({ version: "0.1.0", canUpdate: true }),
  findUpdate: async () => {
    const version = params.get("update");
    return version === null ? null : { version, notes: params.get("notes") };
  },
  installUpdate: async (onProgress) => {
    onProgress({ received: 42, total: 100 });
    await new Promise(() => {});
  },
};

void startApp(platform, document.getElementById("root") as HTMLElement);
