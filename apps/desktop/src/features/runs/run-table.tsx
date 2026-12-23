import type { RunSummary } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { ExplainedFailure, useAttempt } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { LinkButton } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";

export function useOpenReport(): (file: string) => void {
  const { t } = useTranslation("runs");
  const platform = usePlatform();
  const attempt = useAttempt();
  return (file) =>
    void attempt(() =>
      platform.openReport(file).catch(() => {
        throw new ExplainedFailure(t("reportGone"));
      }),
    );
}

export function RunResult({ run }: { run: RunSummary }) {
  const { t } = useTranslation(["runs", "common"]);
  const { failed, passed, status, stopped } = run;
  if (stopped) return <Chip tone="warning">{t("stopped")}</Chip>;
  return (
    <Chip tone={status}>
      {failed > 0
        ? t("failedOf", { failed, total: failed + passed })
        : t(`common:${status}`)}
    </Chip>
  );
}

export function RunTable({ runs }: { runs: readonly RunSummary[] }) {
  const { t } = useTranslation("runs");
  const format = useFormat();
  const { go } = useNavigation();
  return (
    <Table>
      <thead>
        <tr>
          <HeadCell className="w-[22%]">{t("column.time")}</HeadCell>
          <HeadCell className="w-[34%]">{t("column.tests")}</HeadCell>
          <HeadCell className="w-[14%]">{t("column.environment")}</HeadCell>
          <HeadCell className="w-[16%]">{t("column.result")}</HeadCell>
          <HeadCell className="w-[14%]">{t("column.duration")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {runs.map((run) => {
          const [first = "", ...others] = run.tests;
          return (
            <tr key={run.id}>
              <Cell className="text-soft">{format.date(run.startedAt)}</Cell>
              <Cell>
                <LinkButton
                  className="max-w-full [overflow-wrap:anywhere]"
                  onClick={() => go({ name: "result", runId: run.id })}
                >
                  {others.length === 0
                    ? first
                    : t("andMore", { first, count: others.length })}
                </LinkButton>
              </Cell>
              <Cell className="truncate">
                {run.environment ?? t("noEnvironment")}
              </Cell>
              <Cell>
                <RunResult run={run} />
              </Cell>
              <Cell>{format.duration(run.durationMs)}</Cell>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
