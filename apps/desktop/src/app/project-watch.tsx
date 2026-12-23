import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "./app-state.js";
import { useEngine } from "./engine.js";
import { usePlatform } from "./platform.js";

export function ProjectWatch() {
  const { t } = useTranslation("layout");
  const { status, onEvent } = useEngine();
  const { current } = useAppState();
  const platform = usePlatform();
  const queries = useQueryClient();
  const client = status.phase === "ready" ? status.client : undefined;
  const path = current?.path ?? null;
  const title = current
    ? t("windowTitle", { project: current.name })
    : "Probevia";

  useEffect(() => {
    void client?.call("project.watch", { path }).catch(() => undefined);
  }, [client, path]);

  useEffect(
    () =>
      onEvent((event) => {
        if (event.type !== "projectChanged") return;
        void queries.invalidateQueries({ queryKey: [event.path] });
      }),
    [onEvent, queries],
  );

  useEffect(() => {
    void platform.setTitle(title);
  }, [platform, title]);

  return null;
}
