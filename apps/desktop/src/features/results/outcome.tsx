import { textOf } from "@probevia/messages";
import { type ReportControls, useRowTitle } from "@probevia/reporter/ui";
import type { Results, TestReport } from "@probevia/schema";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { classNames } from "../../components/ui/class-names.js";

type StepReport = TestReport["steps"][number];
type Problem = NonNullable<StepReport["problem"]>;

const boxes = {
  passed: { box: "border-passed bg-passed-wash", badge: "bg-passed" },
  failed: { box: "border-failed bg-failed-wash", badge: "bg-failed" },
  stopped: { box: "border-control bg-white", badge: "bg-soft" },
} as const;

function Box({
  look,
  badge,
  title,
  children,
}: {
  look: keyof typeof boxes;
  badge: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section
      className={classNames(
        "flex select-text flex-col gap-2 rounded border-2 px-4 py-3",
        boxes[look].box,
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          className={classNames(
            "rounded-[3px] px-1.5 text-white text-xs leading-5",
            boxes[look].badge,
          )}
        >
          {badge}
        </span>
        <strong className="min-w-0 whitespace-pre-wrap font-semibold [overflow-wrap:anywhere]">
          {title}
        </strong>
      </div>
      {children}
    </section>
  );
}

const comparedKinds: readonly Problem["kind"][] = [
  "text",
  "value",
  "count",
  "url",
  "storage",
];

function Compared({ problem }: { problem: Problem }) {
  const { t } = useTranslation("results");
  const { kind, expected, actual } = problem;
  if (expected === undefined) return null;
  if (!comparedKinds.includes(kind)) {
    return <p className="[overflow-wrap:anywhere]">{expected}</p>;
  }
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 [overflow-wrap:anywhere]">
      <dt className="text-muted">{t("expected")}</dt>
      <dd>{expected}</dd>
      <dt className="text-muted">{t("actual")}</dt>
      <dd className="font-semibold">{actual ?? t("nothing")}</dd>
    </dl>
  );
}

const lineInTest = ({ calls, line }: StepReport) => calls?.[0]?.line ?? line;

function Failure({
  test,
  controls,
}: {
  test: TestReport;
  controls: ReportControls;
}) {
  const { t } = useTranslation("results");
  const language = useLanguage();
  const { go } = useNavigation();
  const rowTitle = useRowTitle();
  const { file, steps, error = "", errorAt, network, row } = test;
  const index = steps.findIndex(({ status }) => status === "failed");
  const step = steps[index];
  const problem = step?.problem;
  const message = textOf({ text: step?.error ?? error }, language);
  const show = (view: Parameters<ReportControls["show"]>[0]) => {
    controls.select(index);
    controls.show(view);
  };
  return (
    <Box
      look="failed"
      badge={
        step
          ? t("failedAt", { step: index + 1, total: steps.length })
          : t("failedOutside")
      }
      title={
        problem
          ? t(`problem.${problem.kind}`, { actual: problem.actual })
          : message
      }
    >
      {problem && (
        <>
          <Compared problem={problem} />
          <p className="text-soft">
            <span className="font-semibold">{t("cause")}</span>{" "}
            {t(`why.${problem.kind}`)}
          </p>
          <details className="text-soft text-xs">
            <summary className="w-fit cursor-pointer">{t("details")}</summary>
            <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
              {message}
            </p>
          </details>
        </>
      )}
      {row && (
        <p className="text-soft [overflow-wrap:anywhere]">
          {t("usedRow", { row: rowTitle(row) })}
        </p>
      )}
      {errorAt && (
        <p className="font-mono text-muted text-xs [overflow-wrap:anywhere]">
          {`${errorAt.file}:${errorAt.line}:${errorAt.column}`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {step && (
          <Button
            size="small"
            onClick={() => go({ name: "test", file, line: lineInTest(step) })}
          >
            {t("fix")}
          </Button>
        )}
        {row && (
          <Button
            size="small"
            onClick={() => go({ name: "test", file, dataRow: row.number })}
          >
            {t("checkRow", { number: row.number })}
          </Button>
        )}
        {problem?.kind === "unreachable" && (
          <Button size="small" onClick={() => go({ name: "settings" })}>
            {t("checkUrl")}
          </Button>
        )}
        {step && step.screenshots.length > 0 && (
          <Button size="small" onClick={() => show("screenshots")}>
            {t("seePicture")}
          </Button>
        )}
        {step?.storage && problem?.kind === "storage" && (
          <Button size="small" onClick={() => show("storage")}>
            {t("seeStorage")}
          </Button>
        )}
        {step && network && (
          <Button size="small" onClick={() => show("network")}>
            {t("seeNetwork")}
          </Button>
        )}
      </div>
    </Box>
  );
}

export function Outcome({
  test,
  capture,
  controls,
}: {
  test: TestReport;
  capture: Results["capture"];
  controls: ReportControls;
}) {
  const { t } = useTranslation("results");
  if (test.stopped) {
    return <Box look="stopped" badge={t("stopped")} title={t("stoppedHelp")} />;
  }
  if (test.status === "failed") {
    return <Failure test={test} controls={controls} />;
  }
  const attempt = test.attempts?.length;
  return (
    <Box
      look="passed"
      badge={
        test.flaky && attempt ? t("passedOnRetry", { attempt }) : t("passed")
      }
      title={t("passedHelp")}
    >
      {!test.video && capture.video !== "always" && (
        <p className="text-soft">{t(`noVideo.${capture.video}`)}</p>
      )}
    </Box>
  );
}
