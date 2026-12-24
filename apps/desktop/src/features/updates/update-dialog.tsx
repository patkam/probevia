import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useDebugging } from "../../app/debugging.js";
import { useUnsavedCount } from "../../app/drafts.js";
import { isMac } from "../../app/is-mac.js";
import { useLanguage } from "../../app/language.js";
import type { NewVersion } from "../../app/platform.js";
import { useRecording } from "../../app/recording.js";
import { type UpdateState, useUpdates } from "../../app/updates.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem } from "../../components/ui/input.js";
import { newThings } from "./new-things.js";

function useBusy(): boolean {
  const run = useCurrentRun();
  const { debug } = useDebugging().current;
  const { recording } = useRecording().current;
  return (
    run?.status === "running" ||
    (debug !== undefined && debug.status !== "closed") ||
    (recording !== undefined && recording.status !== "closed")
  );
}

function Progress({ percent }: { percent: number | undefined }) {
  const { t } = useTranslation("settings");
  const isDownloaded = percent === 100;
  return (
    <div className="flex flex-col gap-1">
      <progress
        aria-label={t("updates.downloading")}
        value={percent}
        max={100}
        className="h-1.5 w-full accent-accent"
      />
      <span role="status" className="text-muted text-xs">
        {isDownloaded
          ? t("updates.opening")
          : t("updates.downloaded", { percent: percent ?? 0 })}
      </span>
    </div>
  );
}

export function UpdateDialog({
  found,
  state,
  onClose,
}: {
  found: NewVersion;
  state: UpdateState;
  onClose(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const language = useLanguage();
  const { version, install } = useUpdates();
  const isBusy = useBusy();
  const unsaved = useUnsavedCount();
  const isInstalling = state.phase === "installing";
  const things = newThings(found.notes ?? "", language);
  return (
    <Dialog
      title={t("updates.dialogTitle", { version: found.version })}
      onClose={() => !isInstalling && onClose()}
      footer={
        <>
          <Button disabled={isInstalling} onClick={onClose}>
            {t("updates.later")}
          </Button>
          <Button
            look="primary"
            disabled={isInstalling || isBusy}
            onClick={() => void install()}
          >
            {t("updates.install")}
          </Button>
        </>
      }
    >
      <p>{t("updates.youHave", { version })}</p>
      {things.length > 0 && (
        <ul
          aria-label={t("updates.whatIsNew")}
          className="flex list-disc flex-col gap-1 pl-4.5"
        >
          {things.map((thing) => (
            <li key={thing}>{thing}</li>
          ))}
        </ul>
      )}
      <p className="text-soft">
        {t(isMac() ? "updates.howItGoesOnMac" : "updates.howItGoes")}
      </p>
      {isBusy && !isInstalling && (
        <FieldProblem>{t("updates.busy")}</FieldProblem>
      )}
      {unsaved > 0 && !isInstalling && (
        <FieldProblem>{t("updates.unsaved", { count: unsaved })}</FieldProblem>
      )}
      {state.phase === "failed" && (
        <FieldProblem>{t("updates.failed")}</FieldProblem>
      )}
      {state.phase === "installing" && <Progress percent={state.percent} />}
    </Dialog>
  );
}
