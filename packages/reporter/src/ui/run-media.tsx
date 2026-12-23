import type { Results, ScreenshotReport, StepReport } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEngineText } from "./engine-text.js";
import { Note } from "./note.js";
import { FileLink, useReportSource } from "./report-files.js";

interface RunMediaProps {
  step: StepReport;
  mode: Results["capture"]["screenshots"];
  stopped: boolean;
}

function Screenshot({
  screenshot,
  failed,
}: {
  screenshot: ScreenshotReport;
  failed: boolean;
}) {
  const { t } = useTranslation("report");
  const { urlOf } = useReportSource();
  const [missing, setMissing] = useState(false);
  const { path, automatic } = screenshot;
  if (missing) return <Note>{t("screenshotMissing", { path })}</Note>;
  const automaticName = t(failed ? "automaticFailed" : "automaticAfter");
  const name = automatic ? automaticName : screenshot.name;
  return (
    <figure>
      <FileLink
        path={path}
        className="block overflow-hidden rounded border border-line bg-white"
      >
        <img
          src={urlOf(path)}
          alt={name}
          onError={() => setMissing(true)}
          className="mx-auto block h-auto max-w-full"
        />
      </FileLink>
      <figcaption className="mt-1.5 text-xs text-muted">{name}</figcaption>
    </figure>
  );
}

export function RunMedia({ step, mode, stopped }: RunMediaProps) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { screenshots, screenshotError, status } = step;
  if (screenshotError !== undefined && screenshots.length === 0) {
    return (
      <Note>{t("screenshotFailed", { reason: say(screenshotError) })}</Note>
    );
  }
  if (status === "skipped") {
    const reason = stopped ? "notReached" : "notRun";
    return <Note>{t(step.reusedSession ? "sessionReused" : reason)}</Note>;
  }
  if (screenshots.length === 0) return <Note>{t(`noScreenshot.${mode}`)}</Note>;
  return (
    <div className="flex flex-col gap-3">
      {screenshots.map((screenshot) => (
        <Screenshot
          key={screenshot.path}
          screenshot={screenshot}
          failed={status === "failed"}
        />
      ))}
    </div>
  );
}
