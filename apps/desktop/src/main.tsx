import { startApp } from "./app/start.js";
import { tauriPlatform } from "./app/tauri-platform.js";
import "./styles.css";

void startApp(tauriPlatform(), document.getElementById("root") as HTMLElement);
