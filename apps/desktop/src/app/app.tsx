import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { AppStateProvider } from "./app-state.js";
import { BrowserWatch } from "./browsers.js";
import { CurrentRunProvider } from "./current-run.js";
import { DebugProvider } from "./debugging.js";
import { DraftsProvider } from "./drafts.js";
import { EngineProvider } from "./engine.js";
import { Layout } from "./layout.js";
import { MockviaTokens } from "./mockvia-tokens.js";
import { NavigationProvider } from "./navigation.js";
import { type Platform, PlatformContext } from "./platform.js";
import { ProjectWatch } from "./project-watch.js";
import { RecordingProvider } from "./recording.js";
import type { SavedState } from "./saved-state.js";
import { UpdatesProvider } from "./updates.js";

export function App({
  platform,
  saved,
}: {
  platform: Platform;
  saved: SavedState;
}) {
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            networkMode: "always",
            refetchOnReconnect: false,
          },
          mutations: { networkMode: "always" },
        },
      }),
  );
  return (
    <PlatformContext value={platform}>
      <QueryClientProvider client={queries}>
        <AppStateProvider initial={saved}>
          <EngineProvider>
            <CurrentRunProvider>
              <DraftsProvider>
                <RecordingProvider>
                  <DebugProvider>
                    <NavigationProvider>
                      <UpdatesProvider>
                        <ProjectWatch />
                        <BrowserWatch />
                        <MockviaTokens />
                        <Layout />
                      </UpdatesProvider>
                    </NavigationProvider>
                  </DebugProvider>
                </RecordingProvider>
              </DraftsProvider>
            </CurrentRunProvider>
          </EngineProvider>
        </AppStateProvider>
      </QueryClientProvider>
    </PlatformContext>
  );
}
