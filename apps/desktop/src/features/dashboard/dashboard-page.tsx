import type { ProjectOverview, RunSummary } from "@probevia/protocol";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useProjectQuery, useProjectQueryOptions } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useNavigation } from "../../app/navigation.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { daysAgo, lastDays } from "../runs/days.js";
import { EnvironmentSelect } from "../runs/environment.js";
import { RunResult, useRunName } from "../runs/run-table.js";
import { RunAllButton } from "../tests/run-all-button.js";
import { DailyResults } from "./daily-results.js";
import { LookFirst } from "./look-first.js";

const recentRuns = 4;
const ranges = ["7", "14"] as const;

type Range = (typeof ranges)[number];

function Figure({
  label,
  children,
  note,
  className,
}: {
  label: string;
  children: ReactNode;
  note: ReactNode;
  className?: string | undefined;
}) {
  return (
    <Card
      aria-label={label}
      className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5"
    >
      <span className="text-muted text-xs">{label}</span>
      <span className={classNames("font-semibold text-[22px]", className)}>
        {children}
      </span>
      <span className="text-muted text-xs">{note}</span>
    </Card>
  );
}

function Figures({
  overview,
  days,
}: {
  overview: ProjectOverview;
  days: number;
}) {
  const { t } = useTranslation("dashboard");
  const format = useFormat();
  const { passed, failed, failing, flaky, written } = overview;
  const { averageMs, averageTestMs } = overview;
  const total = passed + failed;
  return (
    <div className="grid grid-cols-4 gap-2.5">
      <Figure
        label={t("passRate", { count: days })}
        note={total === 0 ? t("noRuns") : t("passRateNote", { passed, total })}
        className={total === 0 ? undefined : "text-passed"}
      >
        {total === 0 ? "–" : `${Math.floor((passed / total) * 100)}%`}
      </Figure>
      <Figure
        label={t("failing")}
        note={
          failing.length > 0
            ? t("failingNote", { total: written })
            : t(total === 0 ? "noRuns" : "noneFailing")
        }
        className={failing.length > 0 ? "text-failed" : undefined}
      >
        {failing.length}
      </Figure>
      <Figure
        label={t("flaky")}
        note={t(flaky.length > 0 ? "flakyNote" : "noFlaky")}
      >
        {flaky.length}
      </Figure>
      <Figure
        label={t("average")}
        note={
          averageMs === undefined
            ? t("noRuns")
            : t("averageNote", { time: format.duration(averageMs) })
        }
      >
        {averageTestMs === undefined ? "–" : format.duration(averageTestMs)}
      </Figure>
    </div>
  );
}

function LatestRuns({ runs }: { runs: readonly RunSummary[] }) {
  const { t } = useTranslation("dashboard");
  const format = useFormat();
  const nameOf = useRunName();
  const { go } = useNavigation();
  return (
    <Card>
      <div className="flex items-center justify-between border-line border-b py-1.5 pr-1.5 pl-3.5">
        <h2 className="font-semibold">{t("recent")}</h2>
        <Button look="quiet" onClick={() => go({ name: "runs" })}>
          {t("seeAll")}
        </Button>
      </div>
      <ul aria-label={t("recent")}>
        {runs.map((run) => (
          <li
            key={run.id}
            className="flex items-center gap-3 border-hairline border-b px-3.5 py-[7px] last:border-b-0"
          >
            <span className="w-32 shrink-0 text-muted">
              {format.ago(run.startedAt)}
            </span>
            <span className="min-w-0 flex-1">
              <LinkButton
                className="max-w-full [overflow-wrap:anywhere]"
                onClick={() => go({ name: "result", runId: run.id })}
              >
                {nameOf(run)}
              </LinkButton>
            </span>
            <span className="w-28 shrink-0 text-muted">
              {format.duration(run.durationMs)}
            </span>
            <RunResult run={run} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function DashboardPage({ path }: { path: string }) {
  const { t } = useTranslation("dashboard");
  const { go } = useNavigation();
  const [range, setRange] = useState<Range>("7");
  const days = Number(range);
  const optionsOf = useProjectQueryOptions();
  const { data: overview, error } = useQuery({
    ...optionsOf("project.overview", { path, from: daysAgo(days - 1) }),
    placeholderData: keepPreviousData,
  });
  const { data: page } = useProjectQuery("project.runs", {
    path,
    limit: recentRuns,
  });
  const empty = overview?.written === 0 && page?.total === 0;
  return (
    <>
      <PageHeader title={t("title")} above={path}>
        <Segmented<Range>
          label={t("range")}
          value={range}
          options={ranges.map((value) => ({
            value,
            label: t("days", { count: Number(value) }),
          }))}
          onChange={setRange}
        />
        <EnvironmentSelect path={path} />
        <RunAllButton path={path} />
      </PageHeader>
      {error && <FailureText error={error} />}
      {empty && (
        <EmptyCard
          title={t("none")}
          actions={
            <Button look="primary" onClick={() => go({ name: "recorder" })}>
              {t("recordFirst")}
            </Button>
          }
        >
          {t("noneHelp")}
        </EmptyCard>
      )}
      {overview && page && !empty && (
        <>
          <Figures overview={overview} days={days} />
          <div className="flex items-stretch gap-2.5">
            <DailyResults
              days={lastDays(days).map(
                (day) =>
                  overview.days.find((found) => found.day === day) ?? {
                    day,
                    passed: 0,
                    failed: 0,
                  },
              )}
            />
            <LookFirst path={path} overview={overview} />
          </div>
          {page.runs.length > 0 && <LatestRuns runs={page.runs} />}
        </>
      )}
    </>
  );
}
