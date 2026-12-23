import type { RunSummary } from "@probevia/protocol";
import { memo } from "react";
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

export function useRunName(): (run: RunSummary) => string {
  const { t } = useTranslation("runs");
  return ({ tests: [first = "", ...others] }) =>
    others.length === 0 ? first : t("andMore", { first, count: others.length });
}

const RunRow = memo(function RunRow({ run }: { run: RunSummary }) {
  const { t } = useTranslation(["runs", "common"]);
  const format = useFormat();
  const { go } = useNavigation();
  const nameOf = useRunName();
  return (
    <tr>
      <Cell className="text-soft">{format.date(run.startedAt)}</Cell>
      <Cell>
        <LinkButton
          className="max-w-full [overflow-wrap:anywhere]"
          onClick={() => go({ name: "result", runId: run.id })}
        >
          {nameOf(run)}
        </LinkButton>
      </Cell>
      <Cell className="[overflow-wrap:anywhere]">
        {[
          run.environment ?? t("noEnvironment"),
          ...run.browsers.map((name) => t(`common:browser.${name}`)),
        ].join(" · ")}
      </Cell>
      <Cell>
        <RunResult run={run} />
      </Cell>
      <Cell>{format.duration(run.durationMs)}</Cell>
    </tr>
  );
});

export function RunTable({ runs }: { runs: readonly RunSummary[] }) {
  const { t } = useTranslation("runs");
  return (
    <Table>
      <thead>
        <tr>
          <HeadCell className="w-[18%]">{t("column.time")}</HeadCell>
          <HeadCell className="w-[36%]">{t("column.tests")}</HeadCell>
          <HeadCell className="w-[20%]">{t("column.environment")}</HeadCell>
          <HeadCell className="w-[14%]">{t("column.result")}</HeadCell>
          <HeadCell className="w-[12%]">{t("column.duration")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {runs.map((run) => (
          <RunRow key={run.id} run={run} />
        ))}
      </tbody>
    </Table>
  );
}
