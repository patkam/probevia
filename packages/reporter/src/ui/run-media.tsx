import { pictureFileName } from "@probevia/core/file-names";
import type { Results, ScreenshotReport, TestReport } from "@probevia/schema";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEngineText } from "./engine-text.js";
import { Note } from "./note.js";
import { FileLink, useReportSource } from "./report-files.js";

interface RunMediaProps {
  test: TestReport;
  selected: number;
  mode: Results["capture"]["screenshots"];
}

function Screenshot({
  screenshot,
  failed,
  action,
}: {
  screenshot: ScreenshotReport;
  failed: boolean;
  action?: ReactNode;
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
      <figcaption className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        {name}
        {action}
      </figcaption>
    </figure>
  );
}

export function RunMedia({ test, selected, mode }: RunMediaProps) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { DownloadButton } = useReportSource();
  const step = test.steps[selected];
  if (!step) return null;
  const { screenshots, screenshotError, status } = step;
  if (screenshotError !== undefined && screenshots.length === 0) {
    return (
      <Note>{t("screenshotFailed", { reason: say(screenshotError) })}</Note>
    );
  }
  if (status === "skipped") {
    const reason = test.stopped ? "notReached" : "notRun";
    return <Note>{t(step.reusedSession ? "sessionReused" : reason)}</Note>;
  }
  if (screenshots.length === 0) return <Note>{t(`noScreenshot.${mode}`)}</Note>;
  return (
    <div className="flex flex-col gap-3">
      {screenshots.map((screenshot, index) => (
        <Screenshot
          key={screenshot.path}
          screenshot={screenshot}
          failed={status === "failed"}
          action={
            screenshots.length > 1 && (
              <DownloadButton
                test={test}
                media={{ kind: "picture", path: screenshot.path }}
                name={pictureFileName(test, selected, index)}
                label={t("media.savePicture")}
              />
            )
          }
        />
      ))}
    </div>
  );
}
