import type { Results, ScreenshotReport, StepReport } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toRelativeUrl } from "./format.js";

interface RunMediaProps {
  step: StepReport;
  mode: Results["capture"]["screenshots"];
}

function Note({ children }: { children: string }) {
  return (
    <p className="rounded border border-line bg-white px-4 py-8 text-center text-[13px] text-muted wrap-anywhere">
      {children}
    </p>
  );
}

function Screenshot({
  screenshot,
  failed,
}: {
  screenshot: ScreenshotReport;
  failed: boolean;
}) {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);
  const { path, automatic } = screenshot;
  if (missing) return <Note>{t("screenshotMissing", { path })}</Note>;
  const automaticName = t(failed ? "automaticFailed" : "automaticAfter");
  const name = automatic ? automaticName : screenshot.name;
  const url = toRelativeUrl(path);
  return (
    <figure>
      <a
        href={url}
        className="block overflow-hidden rounded border border-line bg-white"
      >
        <img
          src={url}
          alt={name}
          onError={() => setMissing(true)}
          className="mx-auto block h-auto max-w-full"
        />
      </a>
      <figcaption className="mt-1.5 text-xs text-muted">{name}</figcaption>
    </figure>
  );
}

export function RunMedia({ step, mode }: RunMediaProps) {
  const { t } = useTranslation();
  const { screenshots, screenshotError, status } = step;
  if (screenshotError !== undefined && screenshots.length === 0) {
    return <Note>{t("screenshotFailed", { reason: screenshotError })}</Note>;
  }
  if (status === "skipped") {
    return <Note>{t(step.reusedSession ? "sessionReused" : "notRun")}</Note>;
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
