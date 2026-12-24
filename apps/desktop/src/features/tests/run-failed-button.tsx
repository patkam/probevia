import { RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type LiveRun, useCurrentRun } from "../../app/current-run.js";
import { useProjectQuery } from "../../app/engine.js";
import { Button } from "../../components/ui/button.js";
import { useStartRun } from "../runs/start-run.js";
import { sortedUnique } from "./filter-tests.js";

export function RunFailedButton({
  path,
  ofRun,
}: {
  path: string;
  ofRun?: Pick<LiveRun, "tests" | "environment">;
}) {
  const { t } = useTranslation("tests");
  const run = useCurrentRun();
  const start = useStartRun();
  const { data } = useProjectQuery("tests.list", { path });
  const failedInRun = ofRun?.tests
    .filter(({ status }) => status === "failed")
    .map(({ file }) => file);
  const failed = (data?.tests ?? []).filter(({ file, lastResult }) =>
    failedInRun ? failedInRun.includes(file) : lastResult?.status === "failed",
  );
  const files = sortedUnique(failed.map(({ file }) => file));
  if (files.length === 0) return null;
  const { environment } = ofRun ?? {};
  return (
    <Button
      disabled={run?.status === "running"}
      onClick={() =>
        start({
          path,
          tests: failed,
          files,
          ...(environment === undefined ? {} : { environment }),
        })
      }
    >
      <RotateCcw size={14} aria-hidden />
      {t("runFailed", { count: files.length })}
    </Button>
  );
}
