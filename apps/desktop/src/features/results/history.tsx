import type { TestRun } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { useFormat } from "../../app/format.js";
import { type ShownTest, useNavigation } from "../../app/navigation.js";
import { classNames } from "../../components/ui/class-names.js";

const shownRuns = 8;

const colors = {
  passed: "bg-passed",
  failed: "bg-failed",
  stopped: "bg-control",
} as const;

const resultOf = ({ stopped, status }: TestRun) =>
  stopped ? "stopped" : status;

export function History({
  path,
  runId,
  test,
}: {
  path: string;
  runId: string;
  test: ShownTest;
}) {
  const { t } = useTranslation(["results", "common"]);
  const { go } = useNavigation();
  const format = useFormat();
  const { data = [] } = useProjectQuery("test.history", {
    path,
    ...test,
    limit: shownRuns,
  });
  if (data.length === 0) return null;
  const count = (wanted: keyof typeof colors) =>
    data.filter((run) => resultOf(run) === wanted).length;
  const labels = {
    passed: t("common:passed"),
    failed: t("common:failed"),
    stopped: t("stopped"),
  };
  return (
    <section
      aria-label={t("history", { count: data.length })}
      className="flex flex-wrap items-center gap-2 text-muted text-xs"
    >
      <span>{t("history", { count: data.length })}</span>
      <ol className="flex gap-0.5">
        {data.toReversed().map((run) => {
          const result = resultOf(run);
          const name = t("historyItem", {
            result: labels[result],
            date: format.date(run.startedAt),
          });
          return (
            <li key={run.runId} className="flex">
              <button
                type="button"
                aria-label={name}
                title={name}
                aria-current={run.runId === runId ? "true" : undefined}
                onClick={() => go({ name: "result", runId: run.runId, test })}
                className="group flex size-6 items-center justify-center"
              >
                <span
                  className={classNames(
                    "size-3.5 rounded-[3px] outline-offset-2 group-aria-[current=true]:outline-2 group-aria-[current=true]:outline-ink",
                    colors[result],
                  )}
                />
              </button>
            </li>
          );
        })}
      </ol>
      <span>
        {t("historySummary", {
          passed: count("passed"),
          failed: count("failed"),
        })}
      </span>
    </section>
  );
}
