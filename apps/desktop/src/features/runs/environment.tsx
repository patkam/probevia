import type { ProjectSummary } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useProjectQuery } from "../../app/engine.js";
import type { SavedState } from "../../app/saved-state.js";
import { Select } from "../../components/ui/select.js";

export function chosenEnvironment(
  { environments }: SavedState,
  project: ProjectSummary | undefined,
): string | undefined {
  const chosen = project && environments[project.path];
  return chosen !== undefined && project?.environments.includes(chosen)
    ? chosen
    : project?.defaultEnvironment;
}

export function EnvironmentSelect({ path }: { path: string }) {
  const { t } = useTranslation("runs");
  const { saved, chooseEnvironment } = useAppState();
  const { data } = useProjectQuery("project.summary", { path });
  const chosen = chosenEnvironment(saved, data);
  if (!data || chosen === undefined) return null;
  return (
    <Select
      label={t("environment")}
      value={chosen}
      options={data.environments.map((name) => ({ value: name, label: name }))}
      onChange={(name) => chooseEnvironment(path, name)}
      className="max-w-[180px]"
    />
  );
}
