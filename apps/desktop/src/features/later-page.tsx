import { useTranslation } from "react-i18next";
import { useNavigation } from "../app/navigation.js";
import { Button } from "../components/ui/button.js";
import { EmptyCard } from "../components/ui/card.js";
import { PageHeader } from "../components/ui/page-header.js";

export function LaterPage({ name }: { name: "recorder" | "reusableSteps" }) {
  const { t } = useTranslation(["later", "layout"]);
  const { go } = useNavigation();
  return (
    <>
      <PageHeader title={t(`layout:${name}`)} />
      <EmptyCard
        title={t(name)}
        actions={
          <Button onClick={() => go({ name: "tests" })}>{t("seeTests")}</Button>
        }
      >
        {t(`${name}Help`)}
      </EmptyCard>
    </>
  );
}
