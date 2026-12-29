import { textOf } from "@probevia/messages";
import { useRowTitle } from "@probevia/reporter/ui";
import { Square } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  isFinishing,
  type LiveRun,
  type LiveStep,
  type LiveTest,
  stepsOf,
  useCurrentRun,
} from "../../app/current-run.js";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useLanguage } from "../../app/language.js";
import { shownTest, useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { RunFailedButton } from "../tests/run-failed-button.js";
import { StepText } from "../tests/step-text.js";
import { useOpenReport } from "./run-table.js";
import { type StepState, StepStatus } from "./step-status.js";

const testStates = {
  waiting: "waiting",
  running: "working",
  passed: "passed",
  failed: "failed",
  stopped: "skipped",
} as const;

const barColors = {
  running: "bg-accent",
  passed: "bg-[#3c8a5a]",
  failed: "bg-[#d9692e]",
  stopped: "bg-[#c49a1a]",
  broken: "bg-[#d9692e]",
} as const;

function useHeadline(run: LiveRun): string {
  const { t } = useTranslation("runs");
  if (isFinishing(run)) return t("finishing");
  if (run.status === "running") return t("running");
  if (run.status === "passed") return t("finishedPassed");
  if (run.status === "broken" || run.status === "stopped") {
    return t(run.status);
  }
  const count = run.tests.filter(({ status }) => status === "failed").length;
  return t("finishedFailed", { count });
}

function Progress({ run }: { run: LiveRun }) {
  const { t } = useTranslation("runs");
  const headline = useHeadline(run);
  const done = run.tests.filter(({ finished }) => finished).length;
  const total = run.tests.length;
  const steps = run.tests.flatMap(stepsOf);
  const passed = steps.filter(({ result }) => result?.status === "passed");
  const skipped = steps.filter(({ result }) => result?.status === "skipped");
  const finishedSteps = steps.filter(({ result }) => result).length;
  return (
    <Card className="flex items-center gap-3 px-4 py-3">
      <strong role="status" className="font-semibold">
        {headline}
      </strong>
      <div className="h-2 flex-1 overflow-hidden rounded bg-hairline">
        <div
          className={classNames("h-full", barColors[run.status])}
          style={{
            width: `${(finishedSteps / Math.max(steps.length, 1)) * 100}%`,
          }}
        />
      </div>
      <span className="text-muted">
        {t("passedSteps", { passed: passed.length, total: steps.length })}
        {skipped.length > 0 &&
          ` · ${t("skippedSteps", { skipped: skipped.length })}`}
        {total > 1 && ` · ${t("doneTests", { done, total })}`}
      </span>
    </Card>
  );
}

function StepRow({
  step,
  number,
  working,
}: {
  step: LiveStep;
  number: number;
  working: boolean;
}) {
  const { t } = useTranslation("runs");
  const language = useLanguage();
  const format = useFormat();
  const { result } = step;
  const state: StepState = result?.status ?? (working ? "working" : "waiting");
  return (
    <li className="flex gap-2.5 border-hairline border-b px-3.5 py-2 last:border-b-0">
      <StepStatus state={state} />
      <div className="flex min-w-0 flex-1 select-text flex-col gap-1">
        <span className="[overflow-wrap:anywhere]">
          {`${number}. `}
          <StepText step={step.step} />
        </span>
        {result?.error && (
          <span className="whitespace-pre-wrap text-failed [overflow-wrap:anywhere]">
            {textOf(result.error, language)}
          </span>
        )}
      </div>
      <span className="shrink-0 text-muted text-xs">
        {result?.reusedSession && t("loggedIn")}
        {result && !result.reusedSession && result.status !== "skipped"
          ? format.duration(result.durationMs)
          : null}
      </span>
    </li>
  );
}

function RunningTestDetails({ test }: { test: LiveTest }) {
  const { t } = useTranslation(["runs", "tests"]);
  const language = useLanguage();
  const rowTitle = useRowTitle();
  const steps = stepsOf(test);
  const next = steps.findIndex(({ result }) => !result);
  const error = test.finished?.error;
  const shownInStep = steps.some(({ result }) => result?.error);
  return (
    <Card className="min-w-[280px] flex-[1_1_320px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-line border-b px-3.5 py-2.5">
        <h2 className="font-semibold [overflow-wrap:anywhere]">{test.name}</h2>
        {test.row && (
          <span className="text-soft text-xs [overflow-wrap:anywhere]">
            {rowTitle(test.row)}
          </span>
        )}
        {test.attempt > 1 && (
          <span className="text-muted text-xs">
            {t("attempt", { attempt: test.attempt })}
          </span>
        )}
        {test.finished?.flaky && (
          <span className="text-muted text-xs">{t("flaky")}</span>
        )}
      </div>
      {error && !shownInStep && (
        <p className="select-text whitespace-pre-wrap px-3.5 py-2 text-failed [overflow-wrap:anywhere]">
          {textOf(error, language)}
        </p>
      )}
      <ol>
        {steps.map((step, index) => (
          <StepRow
            // biome-ignore lint/suspicious/noArrayIndexKey: steps never move
            key={index}
            step={step}
            number={index + 1}
            working={test.status === "running" && index === next}
          />
        ))}
      </ol>
    </Card>
  );
}

function RunDetails({ run }: { run: LiveRun }) {
  const { t } = useTranslation(["runs", "common"]);
  const language = useLanguage();
  const openReport = useOpenReport();
  const rowTitle = useRowTitle();
  const { go } = useNavigation();
  const call = useCall();
  const attempt = useAttempt();
  const [chosen, choose] = useState<number>();
  const working = run.tests.findLastIndex(({ status }) => status !== "waiting");
  const failed = run.tests.findIndex(({ status }) => status === "failed");
  const followed =
    run.status !== "running" && failed >= 0 ? failed : Math.max(working, 0);
  const shown = run.tests[chosen ?? followed];
  const seen = shown?.finished && shownTest(shown);
  const { finished, broken, picture } = run;
  const [stopping, setStopping] = useState(false);
  const stop = async () => {
    setStopping(true);
    await attempt(() => call("run.stop", { runId: run.id }));
  };
  return (
    <>
      <PageHeader
        title={t("title")}
        above={run.environment ?? t("noEnvironment")}
      >
        {run.status === "running" && (
          <Button disabled={stopping} onClick={() => void stop()}>
            <Square size={12} fill="currentColor" aria-hidden />
            {t(stopping ? "stopping" : "stop")}
          </Button>
        )}
        {finished && (
          <>
            <RunFailedButton path={run.path} ofRun={run} />
            <Button onClick={() => openReport(finished.reportFile)}>
              {t("openReport")}
            </Button>
            <Button
              look="primary"
              onClick={() => go({ name: "result", runId: run.id, test: seen })}
            >
              {t("seeResult")}
            </Button>
          </>
        )}
      </PageHeader>
      <Progress run={run} />
      {broken && (
        <Notice tone="failed" title={t("broken")}>
          {textOf(broken, language)}
        </Notice>
      )}
      {run.warnings.map((warning) => (
        <Notice
          key={warning.text}
          tone="warning"
          title={textOf(warning, language)}
        />
      ))}
      <div className="flex flex-wrap items-start gap-3.5">
        <Card className="w-[230px] shrink-0 overflow-hidden">
          <ul aria-label={t("testList")}>
            {run.tests.map((test, index) => (
              <li key={JSON.stringify(shownTest(test))}>
                <button
                  type="button"
                  aria-pressed={test === shown}
                  onClick={() => choose(index)}
                  className="flex w-full items-start gap-2 border-hairline border-b px-2.5 py-2 text-left hover:bg-hover aria-pressed:bg-accent-soft"
                >
                  <StepStatus state={testStates[test.status]} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {test.name}
                    {test.row && (
                      <span className="block text-soft text-xs">
                        {rowTitle(test.row)}
                      </span>
                    )}
                    <span className="block text-muted text-xs">
                      {t(`common:browser.${test.browser}`)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {shown && <RunningTestDetails test={shown} />}
        {run.status === "running" && picture && (
          <figure className="flex min-w-[280px] flex-[1_1_320px] flex-col gap-1.5">
            <figcaption className="text-muted text-xs">
              {t("screenNow")}
            </figcaption>
            <img
              src={`data:image/png;base64,${picture.png}`}
              alt={t("screenOf", { name: run.tests[picture.test]?.name })}
              className="w-full rounded border border-line"
            />
          </figure>
        )}
      </div>
    </>
  );
}

export function RunPage() {
  const { t } = useTranslation("runs");
  const { go } = useNavigation();
  const run = useCurrentRun();
  if (run) return <RunDetails key={run.id} run={run} />;
  return (
    <EmptyCard
      title={t("noRun")}
      actions={
        <Button onClick={() => go({ name: "runs" })}>{t("title")}</Button>
      }
    >
      {t("noneHelp")}
    </EmptyCard>
  );
}
