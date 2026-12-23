import { createRoot } from "react-dom/client";
import { languageOf, startI18n } from "../i18n/index.js";
import { App } from "./app.js";
import type { Platform } from "./platform.js";
import { readSavedState } from "./saved-state.js";

export async function startApp(
  platform: Platform,
  root: HTMLElement,
): Promise<void> {
  const loaded = await platform.loadState().catch(() => undefined);
  const saved = readSavedState(loaded);
  await startI18n(saved.language ?? languageOf(navigator.languages));
  createRoot(root).render(<App platform={platform} saved={saved} />);
}
