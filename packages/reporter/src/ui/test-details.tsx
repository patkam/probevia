import type { Results, TestReport } from "@probevia/schema";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEngineText } from "./engine-text.js";
import { formatTime } from "./format.js";
import { useNetwork } from "./load-network.js";
import { MediaBar } from "./media-bar.js";
import { MockPanel } from "./mock-panel.js";
import { NetworkPanel } from "./network-panel.js";
import { Note } from "./note.js";
import { PoolRows } from "./pool-rows.js";
import { useRowTitle } from "./row-title.js";
import { RunMedia } from "./run-media.js";
import { Segmented } from "./segmented.js";
import { StepDownloads } from "./step-downloads.js";
import { StepOutput } from "./step-output.js";
import { StepTimeline } from "./step-timeline.js";
import { StoragePanel } from "./storage-panel.js";
import { VideoPanel } from "./video-panel.js";

const views = ["video", "screenshots", "network", "storage", "mocks"] as const;

export type ReportView = (typeof views)[number];

export interface ReportControls {
  show(view: ReportView): void;
  select(step: number): void;
}

interface NetworkViewProps {
  test: TestReport;
  capture: Results["capture"];
}

export interface TestDetailsProps extends NetworkViewProps {
  headless?: boolean;
  outcome?(controls: ReportControls): ReactNode;
  footer?: ReactNode;
}

function firstView({ video, steps }: TestReport, selected: number): ReportView {
  const pictured = steps[selected]?.screenshots.length;
  return video && !pictured ? "video" : "screenshots";
}

function firstStepToShow({ steps }: TestReport): number {
  const failed = steps.findIndex(({ status }) => status === "failed");
  if (failed !== -1) return failed;
  const pictured = steps.findLastIndex(
    ({ screenshots }) => screenshots.length > 0,
  );
  return Math.max(pictured, 0);
}

function Outcome({ test }: { test: TestReport }) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  if (test.status === "passed") {
    return (
      <p className="rounded border-2 border-passed bg-passed-wash px-4 py-3 text-[13px] font-semibold text-passed">
        {test.flaky
          ? t("flakyTest", { attempt: test.attempts?.length })
          : t("passedTest")}
      </p>
    );
  }
  if (test.stopped) {
    return (
      <p className="rounded border-2 border-line bg-surface px-4 py-3 text-[13px] font-semibold">
        {t("stoppedTest")}
      </p>
    );
  }
  const index = test.steps.findIndex(({ status }) => status === "failed");
  return (
    <div className="rounded border-2 border-failed bg-failed-wash px-4 py-3">
      <p className="text-[13px] font-semibold text-failed-ink">
        {index === -1
          ? t("failedOutside")
          : t("failedAt", { step: index + 1, total: test.steps.length })}
      </p>
      <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
        {say(test.error ?? "")}
      </p>
      {test.errorAt && (
        <p className="mt-1 font-mono text-xs text-muted wrap-anywhere">
          {test.errorAt.file}:{test.errorAt.line}:{test.errorAt.column}
        </p>
      )}
    </div>
  );
}

function EarlierAttempts({ test }: { test: TestReport }) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { attempts = [] } = test;
  if (attempts.length === 0) return null;
  return (
    <section className="rounded border border-line bg-surface px-4 py-3 text-xs">
      <h3 className="text-[13px] font-semibold">{t("attempts")}</h3>
      <ol className="mt-1 flex flex-col gap-2">
        {attempts.slice(0, -1).map(({ startedAt, error, errorAt }, index) => (
          <li key={startedAt} className="wrap-anywhere">
            <p>
              <span className="text-muted">
                {t("attempt", { attempt: index + 1 })}
              </span>{" "}
              <span className="whitespace-pre-wrap">{say(error ?? "")}</span>
            </p>
            {errorAt && (
              <p className="font-mono text-muted">
                {errorAt.file}:{errorAt.line}:{errorAt.column}
              </p>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-muted">
        {t("lastAttempt", { attempt: attempts.length })}
      </p>
    </section>
  );
}

function NetworkView({ test, capture }: NetworkViewProps) {
  const { t } = useTranslation("report");
  const say = useEngineText();
  const { network, networkError } = test;
  const loaded = useNetwork(network);
  if (networkError !== undefined) {
    return <Note>{t("network.failed", { reason: say(networkError) })}</Note>;
  }
  if (!network) {
    return (
      <Note>{t(capture.network ? "network.nothing" : "network.off")}</Note>
    );
  }
  if (loaded.state === "loading") return <Note>{t("network.loading")}</Note>;
  if (loaded.state === "missing") {
    return <Note>{t("network.missing", { path: network.script })}</Note>;
  }
  return <NetworkPanel har={loaded.har} test={test} />;
}

export function TestDetails({
  test,
  capture,
  headless = false,
  outcome,
  footer,
}: TestDetailsProps) {
  const { t } = useTranslation("report");
  const rowTitle = useRowTitle();
  const [selected, setSelected] = useState(() => firstStepToShow(test));
  const [view, setView] = useState<ReportView>(() => firstView(test, selected));
  const [networkOpened, setNetworkOpened] = useState(false);
  const step = test.steps[selected];
  const show = (next: ReportView) => {
    if (next === "network") setNetworkOpened(true);
    setView(next);
  };
  return (
    <article className="flex min-w-0 flex-col gap-3">
      {!headless && (
        <header>
          <h2 className="text-[15px] font-semibold wrap-anywhere">
            {test.name}
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="font-mono wrap-anywhere">{test.file}</span>
            <span>
              {[test.browser, test.browserVersion].filter(Boolean).join(" ")}
            </span>
            <span>{t("took", { time: formatTime(test.durationMs) })}</span>
            {test.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-[3px] bg-hairline px-1.5 text-[11px] leading-[18px] text-soft"
              >
                {tag}
              </span>
            ))}
          </p>
          {test.row && (
            <p className="text-xs text-soft wrap-anywhere">
              {rowTitle(test.row)}{" "}
              <span className="font-mono text-muted">
                {`${test.row.file}:${test.row.line}`}
              </span>
            </p>
          )}
          {test.session && (
            <p className="text-xs text-muted wrap-anywhere">
              {t(`session.${test.session.state}`, { flow: test.session.flow })}
            </p>
          )}
          <PoolRows pools={test.pools} />
        </header>
      )}
      {outcome?.({ show, select: setSelected }) ?? <Outcome test={test} />}
      <EarlierAttempts test={test} />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <div className="flex min-w-0 flex-col gap-2 max-xl:order-2">
          <div className="max-w-full overflow-x-auto">
            <Segmented<ReportView>
              label={t("view")}
              value={view}
              options={views
                .filter((value) => value !== "mocks" || test.mockvia)
                .map((value) => ({ value, label: t(`views.${value}`) }))}
              onChange={show}
            />
          </div>
          {(view === "video" || view === "screenshots") && (
            <MediaBar test={test} selected={selected} />
          )}
          {view === "video" && (
            <VideoPanel test={test} selected={selected} mode={capture.video} />
          )}
          {networkOpened && (
            <div hidden={view !== "network"}>
              <NetworkView test={test} capture={capture} />
            </div>
          )}
          {view === "storage" && (
            <StoragePanel
              steps={test.steps}
              selected={selected}
              enabled={capture.storage}
            />
          )}
          {view === "mocks" && test.mockvia && <MockPanel use={test.mockvia} />}
          {step && (view === "screenshots" || view === "video") && (
            <>
              {view === "screenshots" && (
                <RunMedia
                  key={selected}
                  test={test}
                  selected={selected}
                  mode={capture.screenshots}
                />
              )}
              <StepDownloads downloads={step.downloads} />
              {step.saved && (
                <p className="text-xs wrap-anywhere">
                  <span className="text-muted">{t("saved")}</span>{" "}
                  <span className="font-mono">
                    {step.saved.name} = {step.saved.value}
                  </span>
                </p>
              )}
              {step.output && <StepOutput output={step.output} />}
              {step.usedFallback !== undefined && (
                <p className="text-xs text-failed-ink wrap-anywhere">
                  {t("usedFallback", { locator: step.usedFallback })}
                </p>
              )}
              <p className="text-xs text-muted">
                {t("line")}{" "}
                <span className="font-mono wrap-anywhere">
                  {step.file ?? test.file}:{step.line}:{step.column}
                </span>
              </p>
              {step.calls?.toReversed().map((call) => (
                <p
                  key={`${call.file}:${call.line}:${call.column}`}
                  className="text-xs text-muted"
                >
                  {t("calledFrom")}{" "}
                  <span className="font-mono wrap-anywhere">
                    {call.file}:{call.line}:{call.column}
                  </span>
                </p>
              ))}
            </>
          )}
          {footer}
        </div>
        <StepTimeline
          steps={test.steps}
          selected={selected}
          onSelect={setSelected}
          videoTimes={view === "video"}
        />
      </div>
    </article>
  );
}
