import { Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useProjectQuery } from "../../app/engine.js";
import { Button } from "../../components/ui/button.js";
import { useStartRun } from "../runs/start-run.js";

export function RunAllButton({ path }: { path: string }) {
  const { t } = useTranslation("tests");
  const run = useCurrentRun();
  const start = useStartRun();
  const { data } = useProjectQuery("tests.list", { path });
  return (
    <Button
      disabled={!data?.tests.length || run?.status === "running"}
      onClick={() => data && start({ path, tests: data.tests })}
    >
      <Play size={14} fill="currentColor" aria-hidden />
      {t("runAll")}
    </Button>
  );
}
