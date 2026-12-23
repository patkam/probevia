import type { Results, TestReport } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatTime } from "./format.js";
import { RunMedia } from "./run-media.js";
import { StepDownloads } from "./step-downloads.js";
import { StepOutput } from "./step-output.js";
import { StepTimeline } from "./step-timeline.js";

interface TestDetailsProps {
  test: TestReport;
  mode: Results["capture"]["screenshots"];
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
  const { t } = useTranslation();
  if (test.status === "passed") {
    return (
      <p className="rounded border-2 border-passed bg-passed-wash px-4 py-3 text-[13px] font-semibold text-passed">
        {test.flaky
          ? t("flakyTest", { attempt: test.attempts?.length })
          : t("passedTest")}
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
        {test.error}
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
  const { t } = useTranslation();
  const { attempts = [] } = test;
  if (attempts.length === 0) return null;
  return (
    <section className="rounded border border-line bg-white px-4 py-3 text-xs">
      <h3 className="text-[13px] font-semibold">{t("attempts")}</h3>
      <ol className="mt-1 flex flex-col gap-2">
        {attempts.slice(0, -1).map(({ startedAt, error, errorAt }, index) => (
          <li key={startedAt} className="wrap-anywhere">
            <p>
              <span className="text-muted">
                {t("attempt", { attempt: index + 1 })}
              </span>{" "}
              <span className="whitespace-pre-wrap">{error}</span>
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

export function TestDetails({ test, mode }: TestDetailsProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(() => firstStepToShow(test));
  const step = test.steps[selected];
  return (
    <article className="flex min-w-0 flex-col gap-3">
      <header>
        <h2 className="text-[15px] font-semibold wrap-anywhere">{test.name}</h2>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="font-mono wrap-anywhere">{test.file}</span>
          <span>{test.browser}</span>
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
        {test.session && (
          <p className="text-xs text-muted wrap-anywhere">
            {t(`session.${test.session.state}`, { flow: test.session.flow })}
          </p>
        )}
      </header>
      <Outcome test={test} />
      <EarlierAttempts test={test} />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <div className="flex min-w-0 flex-col gap-2 max-xl:order-2">
          {step && (
            <>
              <RunMedia key={selected} step={step} mode={mode} />
              <StepDownloads downloads={step.downloads} />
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
        </div>
        <StepTimeline
          steps={test.steps}
          selected={selected}
          onSelect={setSelected}
        />
      </div>
    </article>
  );
}
