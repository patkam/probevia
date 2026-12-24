import { textOf } from "@probevia/messages";
import type { StepPlace, TestSummary } from "@probevia/protocol";
import { Crosshair, FastForward, Square, StepForward } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { type DebugOf, useDebugging } from "../../app/debugging.js";
import type { DraftStep } from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { useCall } from "../../app/engine.js";
import { useLanguage } from "../../app/language.js";
import { useRecording } from "../../app/recording.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { PointingPanel } from "../inspector/inspector-panel.js";
import { useElementLabels } from "../recorder/open-browser.js";
import { useWhenReady } from "../runs/start-run.js";
import { StepText } from "../tests/step-text.js";
import { PickedPanel } from "./pointing.js";

export interface Inspected {
  environment?: string | undefined;
  breakpoints: StepPlace[];
}

export function useStartDebugging(
  path: string,
  test: TestSummary,
  row: number | undefined,
) {
  const call = useCall();
  const whenReady = useWhenReady();
  const labels = useElementLabels();
  const { start } = useDebugging();
  const { current, forget } = useRecording();
  return (steps: readonly DraftStep[], inspected?: Inspected) =>
    whenReady(
      { path, tests: [test], firstBrowserOnly: true },
      async (chosen) => {
        const { environment = chosen, breakpoints } = inspected ?? {};
        if (current.purpose.for === "point" && current.recording) {
          await call("record.close", {});
          forget();
        }
        await start(
          {
            path,
            file: test.file,
            labels,
            ...(environment === undefined ? {} : { environment }),
            ...(row === undefined ? {} : { row }),
            ...(breakpoints ? { breakpoints, inspect: true } : {}),
          },
          steps,
        );
      },
    );
}

export function DebugPanel({
  path,
  editor,
  debug,
}: {
  path: string;
  editor: OpenDraft;
  debug: DebugOf;
}) {
  const { t } = useTranslation("editor");
  const language = useLanguage();
  const { select } = editor;
  const { next, isOpen, isPaused, pointed, picked, pickCount } = debug;
  const nextId = isPaused ? next?.id : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: selects the step once when the run stops there
  useEffect(() => {
    if (nextId !== undefined) select(nextId);
  }, [nextId]);
  if (!debug.debug) return null;
  const { status, next: place, row, error } = debug.debug;
  const flow = place?.flows.at(-1);
  return (
    <>
      <Card
        aria-label={t("debug.title")}
        className="flex flex-col gap-2.5 border-accent p-3.5"
      >
        <p role="status" className="font-semibold">
          {t(`debug.status.${status}`, { number: (place?.index ?? 0) + 1 })}
        </p>
        {row && (
          <p className="text-muted text-xs">
            {t("debug.row", { number: row.number })}
          </p>
        )}
        {error && (
          <p className="select-text [overflow-wrap:anywhere]">
            {textOf(error, language)}
          </p>
        )}
        {place && (
          <p className="rounded-[3px] bg-accent-soft px-2.5 py-2 [overflow-wrap:anywhere]">
            <StepText step={flow || !next ? place.step : next.step} />
          </p>
        )}
        {flow && (
          <p className="text-muted text-xs">
            {t("debug.inFlow", { name: flow })}
          </p>
        )}
        {place?.error && (
          <Notice tone="failed" title={t("debug.failed")}>
            <p className="select-text whitespace-pre-wrap [overflow-wrap:anywhere]">
              {textOf(place.error, language)}
            </p>
            {!flow && <p>{t("debug.failedHelp")}</p>}
          </Notice>
        )}
        <div className="flex flex-wrap gap-1.5">
          {place && (
            <>
              <Button
                look="primary"
                disabled={!debug.canResume}
                onClick={() => void debug.resume("nextStep")}
              >
                <StepForward size={14} aria-hidden />
                {t(place.error ? "debug.retry" : "debug.next")}
              </Button>
              <Button
                disabled={!debug.canResume}
                onClick={() => void debug.resume("breakpoint")}
              >
                <FastForward size={14} aria-hidden />
                {t(debug.hasStopAhead ? "debug.toBreakpoint" : "debug.toEnd")}
              </Button>
              <Button
                disabled={!isPaused}
                onClick={() => void debug.pick(true)}
              >
                <Crosshair size={14} aria-hidden />
                {t("debug.inspector")}
              </Button>
            </>
          )}
          <Button
            look={status === "done" || !isOpen ? "plain" : "danger"}
            onClick={() => void debug.stop()}
          >
            {isOpen && status !== "done" && (
              <Square size={12} fill="currentColor" aria-hidden />
            )}
            {t(
              !isOpen
                ? "debug.closePanel"
                : status === "done"
                  ? "debug.close"
                  : "debug.stop",
            )}
          </Button>
        </div>
        {isPaused && !debug.isComplete && (
          <p role="alert" className="text-failed text-xs">
            {t("debug.incomplete")}
          </p>
        )}
        {isPaused && debug.isComplete && (
          <p className="text-muted text-xs">{t("debug.help")}</p>
        )}
        {isOpen && debug.needsRestart && (
          <p className="text-[#6b5210] text-xs">{t("debug.needsRestart")}</p>
        )}
      </Card>
      {status === "picking" && (
        <PointingPanel
          pointed={pointed}
          onCancel={() => void debug.pick(false)}
        />
      )}
      {isPaused && picked && (
        <PickedPanel
          key={pickCount}
          path={path}
          editor={editor}
          element={picked}
          onClose={debug.closePick}
        />
      )}
    </>
  );
}
