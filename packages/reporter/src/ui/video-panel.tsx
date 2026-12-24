import type { Results, TestReport } from "@probevia/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEngineText } from "./engine-text.js";
import { formatVideoTime } from "./format.js";
import { Note } from "./note.js";
import { useReportSource } from "./report-files.js";

interface VideoPanelProps {
  test: TestReport;
  selected: number;
  mode: Results["capture"]["video"];
}

function Player({ path, startMs }: { path: string; startMs?: number }) {
  const { t } = useTranslation("report");
  const { urlOf } = useReportSource();
  const video = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState(false);
  const seek = useCallback(() => {
    if (!video.current || startMs === undefined) return;
    video.current.pause();
    video.current.currentTime = startMs / 1000;
  }, [startMs]);
  useEffect(seek, [seek]);
  if (broken) return <Note>{t("videoMissing", { path })}</Note>;
  return (
    <video
      ref={video}
      src={urlOf(path)}
      controls
      muted
      playsInline
      preload="auto"
      aria-label={t("views.video")}
      onLoadedMetadata={seek}
      onError={() => setBroken(true)}
      className="block h-auto w-full rounded border border-line bg-console"
    />
  );
}

export function VideoPanel({ test, selected, mode }: VideoPanelProps) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { stepText } = useReportSource();
  const { video, videoError, status, steps } = test;
  const step = steps[selected];
  if (!video) {
    if (videoError !== undefined) {
      return <Note>{t("videoFailed", { reason: say(videoError) })}</Note>;
    }
    const passed = mode === "on-failure" && status === "passed";
    return <Note>{t(`noVideo.${passed ? "passed" : mode}`)}</Note>;
  }
  return (
    <figure>
      <Player path={video.path} startMs={step?.videoTimeMs} />
      {step && (
        <figcaption className="mt-1.5 text-xs text-muted wrap-anywhere">
          {selected + 1}. {stepText(step)}{" "}
          <span className="font-mono">
            {step.videoTimeMs === undefined
              ? t("notInVideo")
              : formatVideoTime(step.videoTimeMs)}
          </span>
        </figcaption>
      )}
      {videoError !== undefined && (
        <p className="mt-1 text-xs text-failed-ink wrap-anywhere">
          {say(videoError)}
        </p>
      )}
    </figure>
  );
}
