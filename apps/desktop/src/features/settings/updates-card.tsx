import { useTranslation } from "react-i18next";
import { useUpdates } from "../../app/updates.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Tick } from "../../components/ui/tick.js";
import { UpdateButton } from "../updates/update-notice.js";

export function UpdatesCard() {
  const { t } = useTranslation("settings");
  const {
    version,
    canUpdate,
    state,
    check,
    checksByItself,
    setChecksByItself,
  } = useUpdates();
  if (version === undefined) return null;
  const { phase } = state;
  return (
    <Card aria-label={t("updates.title")} className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("updates.title")}</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="select-text">{t("updates.current", { version })}</span>
        {canUpdate && !("found" in state) && (
          <Button disabled={phase === "checking"} onClick={() => void check()}>
            {t(phase === "checking" ? "updates.checking" : "updates.check")}
          </Button>
        )}
        <UpdateButton />
      </div>
      {(phase === "newest" || phase === "unreachable") && (
        <p role="status" className="text-soft">
          {t(`updates.${phase}`)}
        </p>
      )}
      {canUpdate ? (
        <>
          <Tick
            label={t("updates.byItself")}
            checked={checksByItself}
            onChange={setChecksByItself}
          />
          <p className="text-muted text-xs">{t("updates.byItselfHelp")}</p>
        </>
      ) : (
        <p className="text-muted text-xs">{t("updates.cannot")}</p>
      )}
    </Card>
  );
}
