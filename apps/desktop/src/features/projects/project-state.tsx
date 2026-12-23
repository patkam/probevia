import type { ProjectSummary } from "@probevia/protocol";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText, ProblemList } from "../../app/failures.js";
import { baseName, parentOf } from "../../app/saved-state.js";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { LanguageCard } from "../settings/language-card.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";

export function UnreadableProject({ summary }: { summary: ProjectSummary }) {
  const { t } = useTranslation("projects");
  const { removeProject } = useAppState();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const { path, state, problems } = summary;
  if (state === "ready") return null;
  return (
    <EmptyCard
      title={t(`state.${state}`)}
      actions={
        <>
          <Button look="primary" onClick={openExisting}>
            {t("chooseAnother")}
          </Button>
          {state === "noConfig" && (
            <Button
              onClick={() =>
                create({ name: baseName(path), location: parentOf(path) })
              }
            >
              {t("createHere")}
            </Button>
          )}
          <Button look="danger" onClick={() => removeProject(path)}>
            {t("removeFromList")}
          </Button>
        </>
      }
    >
      <p className="mb-2 select-text font-mono text-xs [overflow-wrap:anywhere]">
        {path}
      </p>
      <p>{t(`stateHelp.${state}`)}</p>
      {problems.length > 0 && (
        <div className="mt-2">
          <ProblemList problems={problems} />
        </div>
      )}
    </EmptyCard>
  );
}

export function ProjectStatePage({
  path,
  settings,
  children,
}: {
  path: string;
  settings: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { renameProject } = useAppState();
  const { data, error } = useProjectQuery("project.summary", { path });
  const name = data?.name;
  useEffect(() => {
    if (name !== undefined) renameProject(path, name);
  }, [name, path, renameProject]);
  if (error) return <FailureText error={error} />;
  if (!data) return <p role="status">{t("loading")}</p>;
  if (data.state === "ready") return children;
  return (
    <>
      <UnreadableProject summary={data} />
      {settings && <LanguageCard />}
    </>
  );
}
