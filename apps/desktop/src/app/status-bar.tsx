import { languages } from "@probevia/messages";
import { useTranslation } from "react-i18next";
import { classNames } from "../components/ui/class-names.js";
import { languageNames } from "../i18n/index.js";
import { useAppState } from "./app-state.js";
import { useCurrentRun } from "./current-run.js";
import { useDebugging } from "./debugging.js";
import { useEngine, useProjectQuery } from "./engine.js";
import { useLanguage, useSetLanguage } from "./language.js";
import { useNavigation } from "./navigation.js";

const dots = {
  connecting: "bg-[#c58b00]",
  ready: "bg-[#3c8a5a]",
  failed: "bg-[#d9692e]",
} as const;

function TestCount({ path }: { path: string }) {
  const { t } = useTranslation();
  const { data } = useProjectQuery("project.summary", { path });
  return data?.state === "ready" ? (
    <span>{t("count", { count: data.testCount })}</span>
  ) : null;
}

function McpState({ path }: { path: string }) {
  const { t } = useTranslation("layout");
  const { go } = useNavigation();
  const { data } = useProjectQuery("project.settings", { path });
  if (!data) return null;
  const { enabled } = data.mcp;
  return (
    <button
      type="button"
      onClick={() => go({ name: "settings" })}
      className="inline-flex items-center gap-1.5 hover:underline"
    >
      <span
        className={classNames(
          "size-2 rounded-full",
          enabled ? dots.ready : "bg-[#9aa1ad]",
        )}
      />
      {t(enabled ? "mcpOn" : "mcpOff")}
    </button>
  );
}

export function StatusBar() {
  const { t } = useTranslation("layout");
  const { status } = useEngine();
  const { current } = useAppState();
  const run = useCurrentRun();
  const { go } = useNavigation();
  const { debug } = useDebugging().current;
  const debugged = debug?.path === current?.path ? debug : undefined;
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  const done = run?.tests.filter(({ finished }) => finished).length;
  return (
    <footer className="flex h-6 shrink-0 items-center gap-4.5 border-edge border-t bg-sidebar px-3 text-[11px] text-soft">
      <span className="inline-flex items-center gap-1.5">
        <span
          className={classNames("size-2 rounded-full", dots[status.phase])}
        />
        {t(`engine.${status.phase}`)}
      </span>
      {current && <TestCount path={current.path} />}
      {current && <McpState path={current.path} />}
      {run?.status === "running" && (
        <button
          type="button"
          onClick={() => go({ name: "run" })}
          className="text-accent hover:underline"
        >
          {t("running", { done, total: run.tests.length })}
        </button>
      )}
      {debugged && debugged.status !== "closed" && (
        <button
          type="button"
          onClick={() => go({ name: "test", file: debugged.file })}
          className="text-accent hover:underline"
        >
          {t("debugging", { file: debugged.file })}
        </button>
      )}
      <span className="flex-1" />
      {languages
        .filter((other) => other !== language)
        .map((other) => (
          <button
            key={other}
            type="button"
            lang={other}
            onClick={() => setLanguage(other)}
            className="text-accent hover:underline"
          >
            {languageNames[other]}
          </button>
        ))}
      {status.phase === "ready" && (
        <span>{t("engineVersion", { version: status.version })}</span>
      )}
      <span>{t("offline")}</span>
    </footer>
  );
}
