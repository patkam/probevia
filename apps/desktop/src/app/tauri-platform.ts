import type { EngineConnection } from "@probevia/protocol";
import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { LazyStore } from "@tauri-apps/plugin-store";
import type {
  AppVersion,
  Downloaded,
  NewVersion,
  Platform,
} from "./platform.js";

const stateKey = "state";

export function tauriPlatform(): Platform {
  const store = new LazyStore("probevia.json");
  return {
    connectEngine: () => invoke<EngineConnection>("engine_connection"),
    loadState: () => store.get(stateKey),
    saveState: async (state) => {
      await store.set(stateKey, state);
      await store.save();
    },
    pickFolder: async (title) =>
      (await open({ directory: true, title })) ?? undefined,
    pickCsvFile: async (title) =>
      (await open({
        title,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      })) ?? undefined,
    pickSaveFile: async (name) =>
      (await save({ defaultPath: name })) ?? undefined,
    showInFolder: (path) => invoke("show_project", { path }),
    openReport: (path) => invoke("open_report", { path }),
    setTitle: (title) => getCurrentWindow().setTitle(title),
    setTheme: (theme) =>
      getCurrentWindow().setTheme(theme === "system" ? null : theme),
    appVersion: () => invoke<AppVersion>("app_version"),
    findUpdate: () => invoke<NewVersion | null>("find_update"),
    installUpdate: (onProgress) =>
      invoke("install_update", {
        progress: new Channel<Downloaded>(onProgress),
      }),
  };
}
