import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { EmptyCard } from "../../components/ui/card.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";

export function WelcomePage() {
  const { t } = useTranslation("projects");
  const create = useCreateProject();
  const openExisting = useOpenProject();
  return (
    <EmptyCard
      title={t("welcome")}
      actions={
        <>
          <Button look="primary" onClick={() => create()}>
            {t("create")}
          </Button>
          <Button onClick={openExisting}>{t("openExisting")}</Button>
        </>
      }
    >
      {t("welcomeHelp")}
    </EmptyCard>
  );
}
