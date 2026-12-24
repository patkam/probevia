import { pictureFileName, videoFileName } from "@probevia/core/file-names";
import type { StepReport, TestReport } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatLength } from "./format.js";
import { useReportSource } from "./report-files.js";

function VideoLength({ path }: { path: string }) {
  const { t } = useTranslation("report");
  const { urlOf } = useReportSource();
  const [seconds, setSeconds] = useState(Number.NaN);
  return (
    <>
      <video
        hidden
        muted
        preload="metadata"
        src={urlOf(path)}
        onLoadedMetadata={({ currentTarget }) =>
          setSeconds(currentTarget.duration)
        }
      />
      {t("media.video", {
        length: Number.isFinite(seconds) ? formatLength(seconds) : "–",
      })}
    </>
  );
}

export function MediaBar({
  test,
  selected,
}: {
  test: TestReport;
  selected: number;
}) {
  const { t } = useTranslation("report");
  const { DownloadButton, mediaActions } = useReportSource();
  const { steps, video } = test;
  const count = steps.reduce(
    (sum, { screenshots }: StepReport) => sum + screenshots.length,
    0,
  );
  const shown = steps[selected]?.screenshots ?? [];
  const [picture] = shown;
  if (count === 0 && !video) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded border border-line bg-surface px-2.5 py-1.5 text-xs">
      <span className="mr-auto text-muted">
        {t("media.pictures", { count })}
        {video && (
          <>
            {" · "}
            <VideoLength key={video.path} path={video.path} />
          </>
        )}
      </span>
      {shown.length === 1 && picture && (
        <DownloadButton
          key={picture.path}
          test={test}
          media={{ kind: "picture", path: picture.path }}
          name={pictureFileName(test, selected)}
          label={t("media.savePicture")}
        />
      )}
      {video && (
        <DownloadButton
          key={video.path}
          test={test}
          media={{ kind: "video" }}
          name={videoFileName(test, video.path)}
          label={t("media.saveVideo")}
        />
      )}
      {mediaActions?.(test)}
    </div>
  );
}
