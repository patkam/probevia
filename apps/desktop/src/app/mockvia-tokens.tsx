import type { ProjectSettings } from "@probevia/protocol";
import { isOnThisComputer } from "@probevia/schema";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAppState } from "./app-state.js";
import { useEngine, useProjectQuery } from "./engine.js";
import { usePlatform } from "./platform.js";

const tokenKey = (server: string) => ["mockvia token", server];
export const serverOf = (url: string) => url.trim().replace(/\/+$/, "");

export function needsToken(url: string): boolean {
  return URL.canParse(url) && !url.includes("${") && !isOnThisComputer(url);
}

export function useMockviaToken(url: string) {
  const platform = usePlatform();
  const server = serverOf(url);
  return useQuery({
    queryKey: tokenKey(server),
    queryFn: () => platform.readMockviaToken(server),
    enabled: needsToken(url),
  });
}

function serversIn({ mockvia, environments }: ProjectSettings): string[] {
  const urls = [mockvia, ...environments.map((item) => item.mockvia)].flatMap(
    ({ url }) => (url !== undefined && needsToken(url) ? [serverOf(url)] : []),
  );
  return [...new Set(urls)];
}

function ServerToken({ server }: { server: string }) {
  const { status } = useEngine();
  const { data: token } = useMockviaToken(server);
  const client = status.phase === "ready" ? status.client : undefined;
  useEffect(() => {
    if (token === undefined) return;
    void client
      ?.call("mockvia.useToken", { url: server, token })
      .catch(() => undefined);
  }, [client, server, token]);
  return null;
}

function ProjectTokens({ path }: { path: string }) {
  const { data } = useProjectQuery("project.settings", { path });
  return data
    ? serversIn(data).map((server) => (
        <ServerToken key={server} server={server} />
      ))
    : null;
}

export function MockviaTokens() {
  const { current } = useAppState();
  return current ? <ProjectTokens path={current.path} /> : null;
}
