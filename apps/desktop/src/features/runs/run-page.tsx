import { textOf } from "@probevia/messages";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LiveRun,
  type LiveStep,
  type LiveTest,
  stepsOf,
  useCurrentRun,
} from "../../app/current-run.js";
import { useFormat } from "../../app/format.js";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { StepText } from "../tests/step-text.js";
import { useOpenReport } from "./run-table.js";
import { type StepState, StepStatus } from "./step-status.js";

const testStates = {
  waiting: "waiting",
  running: "working",
  passed: "passed",
  failed: "failed",
} as const;

const barColors = {
  running: "bg-accent",
  passed: "bg-[#3c8a5a]",
  failed: "bg-[#d9692e]",
  broken: "bg-[#d9692e]",
} as const;

function useHeadline(run: LiveRun): string {
  const { t } = useTranslation("runs");
  if (run.status === "running") return t("running");
  if (run.status === "passed") return t("finishedPassed");
  if (run.status === "broken") return t("broken");
  const count = run.tests.filter(({ status }) => status === "failed").length;
  return t("finishedFailed", { count });
}

function Progress({ run }: { run: LiveRun }) {
  const headline = useHeadline(run);
  const done = run.tests.filter(({ finished }) => finished).length;
  const total = run.tests.length;
  return (
    <Card className="flex items-center gap-3 px-4 py-3">
      <strong role="status" className="font-semibold">
        {headline}
      </strong>
      <div className="h-2 flex-1 overflow-hidden rounded bg-hairline">
        <div
          className={classNames("h-full", barColors[run.status])}
          style={{ width: `${(done / total) * 100}%` }}
        />
      </div>
      <span className="font-mono text-muted">{`${done}/${total}`}</span>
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
  const steps = stepsOf(test);
  const next = steps.findIndex(({ result }) => !result);
  const error = test.finished?.error;
  const shownInStep = steps.some(({ result }) => result?.error);
  return (
    <Card className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-line border-b px-3.5 py-2.5">
        <h2 className="font-semibold [overflow-wrap:anywhere]">{test.name}</h2>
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
  const [chosen, choose] = useState<number>();
  const working = run.tests.findLastIndex(({ status }) => status !== "waiting");
  const failed = run.tests.findIndex(({ status }) => status === "failed");
  const followed =
    run.status !== "running" && failed >= 0 ? failed : Math.max(working, 0);
  const shown = run.tests[chosen ?? followed];
  const { finished, broken } = run;
  return (
    <>
      <PageHeader
        title={t("title")}
        above={run.environment ?? t("noEnvironment")}
      >
        {finished && (
          <Button
            look="primary"
            onClick={() => openReport(finished.reportFile)}
          >
            {t("openReport")}
          </Button>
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
      <div className="flex items-start gap-3.5">
        <Card className="w-[280px] shrink-0 overflow-hidden">
          <ul aria-label={t("testList")}>
            {run.tests.map((test, index) => (
              <li key={`${test.file}:${test.name}:${test.browser}`}>
                <button
                  type="button"
                  aria-pressed={test === shown}
                  onClick={() => choose(index)}
                  className="flex w-full items-start gap-2 border-hairline border-b px-2.5 py-2 text-left hover:bg-[#f0f1f3] aria-pressed:bg-accent-soft"
                >
                  <StepStatus state={testStates[test.status]} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {test.name}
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
