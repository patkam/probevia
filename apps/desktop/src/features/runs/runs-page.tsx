import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { RunTable } from "./run-table.js";

const shownRuns = 100;

export function RunsPage({ path }: { path: string }) {
  const { t } = useTranslation("runs");
  const { go } = useNavigation();
  const current = useCurrentRun();
  const { data, error } = useProjectQuery("project.runs", {
    path,
    limit: shownRuns,
  });
  return (
    <>
      <PageHeader title={t("title")} above={path}>
        {current?.path === path ? (
          <Button onClick={() => go({ name: "run" })}>{t("current")}</Button>
        ) : (
          <span className="text-muted text-xs">{t("help")}</span>
        )}
      </PageHeader>
      {error && <FailureText error={error} />}
      {data?.length === 0 && (
        <EmptyCard title={t("none")}>{t("noneHelp")}</EmptyCard>
      )}
      {data && data.length > 0 && <RunTable runs={data} />}
    </>
  );
}
