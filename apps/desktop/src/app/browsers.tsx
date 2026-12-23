import type { BrowserState } from "@probevia/protocol";
import type { DownloadableBrowser } from "@probevia/schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useCall, useEngine } from "./engine.js";

const queryKey = ["browsers"];

export function useBrowsers(): readonly BrowserState[] {
  const call = useCall();
  const { status } = useEngine();
  const { data } = useQuery({
    queryKey,
    queryFn: () => call("browser.list", {}),
    enabled: status.phase === "ready",
  });
  return data ?? [];
}

export function useDownloadBrowser() {
  const call = useCall();
  const queries = useQueryClient();
  return async (browser: DownloadableBrowser) => {
    await call("browser.install", { browser });
    await queries.invalidateQueries({ queryKey });
  };
}

export function BrowserWatch() {
  const { onEvent } = useEngine();
  const queries = useQueryClient();
  useEffect(
    () =>
      onEvent((event) => {
        if (event.type === "browserInstalled") void queries.invalidateQueries();
        if (event.type !== "browserProgress") return;
        queries.setQueryData<BrowserState[]>(queryKey, (states) =>
          states?.map((state) =>
            state.browser === event.browser
              ? { ...state, downloading: event.progress }
              : state,
          ),
        );
      }),
    [onEvent, queries],
  );
  return null;
}
