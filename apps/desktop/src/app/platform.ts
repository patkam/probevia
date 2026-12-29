import type { EngineConnection } from "@probevia/protocol";
import { createContext, useContext } from "react";
import type { Theme } from "./saved-state.js";

export interface AppVersion {
  version: string;
  canUpdate: boolean;
}

export interface NewVersion {
  version: string;
  notes: string | null;
}

export interface Downloaded {
  received: number;
  total: number | null;
}

export type FileDrop =
  { type: "over" } | { type: "leave" } | { type: "drop"; files: string[] };

export interface Platform {
  connectEngine(): Promise<EngineConnection>;
  loadState(): Promise<unknown>;
  saveState(state: unknown): Promise<void>;
  pickFolder(title: string): Promise<string | undefined>;
  pickCsvFile(title: string): Promise<string | undefined>;
  pickTestFiles(title: string): Promise<string[]>;
  onFileDrop(listener: (drop: FileDrop) => void): () => void;
  pickSaveFile(name: string): Promise<string | undefined>;
  showInFolder(path: string): Promise<void>;
  openReport(path: string): Promise<void>;
  readMockviaToken(server: string): Promise<string | null>;
  saveMockviaToken(server: string, token: string): Promise<void>;
  deleteMockviaToken(server: string): Promise<void>;
  setTitle(title: string): Promise<void>;
  setTheme(theme: Theme): Promise<void>;
  appVersion(): Promise<AppVersion>;
  findUpdate(): Promise<NewVersion | null>;
  installUpdate(onProgress: (progress: Downloaded) => void): Promise<void>;
}

export const PlatformContext = createContext<Platform | undefined>(undefined);

export function usePlatform(): Platform {
  const platform = useContext(PlatformContext);
  if (!platform) throw new Error("no platform");
  return platform;
}
