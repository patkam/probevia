import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard } from "../../components/ui/card.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { EnvironmentSelect } from "../runs/environment.js";
import { RunResult, RunTable } from "../runs/run-table.js";
import { RunAllButton } from "../tests/run-all-button.js";

const recentRuns = 5;

function Figure({
  label,
  children,
  note,
}: {
  label: string;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5">
      <span className="text-muted text-xs">{label}</span>
      <span className="truncate font-semibold text-xl">{children}</span>
      <span className="truncate text-muted text-xs">{note}</span>
    </Card>
  );
}

export function DashboardPage({ path }: { path: string }) {
  const { t } = useTranslation(["dashboard", "common"]);
  const format = useFormat();
  const { go } = useNavigation();
  const { data: project } = useProjectQuery("project.summary", { path });
  const { data, error } = useProjectQuery("project.runs", {
    path,
    limit: recentRuns,
  });
  const runs = data?.runs;
  const lastRun = project?.lastRun;
  return (
    <>
      <PageHeader title={t("title")} above={path}>
        <EnvironmentSelect path={path} />
        <RunAllButton path={path} />
      </PageHeader>
      {error && <FailureText error={error} />}
      {project && (
        <div className="grid grid-cols-3 gap-2.5">
          <Figure label={t("tests")}>{project.testCount}</Figure>
          <Figure
            label={t("lastRun")}
            note={lastRun && format.ago(lastRun.startedAt)}
          >
            {lastRun ? <RunResult run={lastRun} /> : t("common:neverRun")}
          </Figure>
          <Figure
            label={t("website")}
            note={project.browser && t(`common:browser.${project.browser}`)}
          >
            <span className="font-mono font-normal text-[13px]">
              {project.url}
            </span>
          </Figure>
        </div>
      )}
      {runs?.length === 0 && (
        <EmptyCard title={t("none")}>{t("noneHelp")}</EmptyCard>
      )}
      {runs && runs.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("recent")}</h2>
            <Button look="quiet" onClick={() => go({ name: "runs" })}>
              {t("seeAll")}
            </Button>
          </div>
          <RunTable runs={runs} />
        </>
      )}
    </>
  );
}
