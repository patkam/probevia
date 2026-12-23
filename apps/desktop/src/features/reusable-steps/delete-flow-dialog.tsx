import type { FlowSummary } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FlowCallers } from "./flow-callers.js";

export function DeleteFlowDialog({
  path,
  flow,
  onDeleted,
  onClose,
}: {
  path: string;
  flow: FlowSummary;
  onDeleted(): void;
  onClose(): void;
}) {
  const { t } = useTranslation(["flows", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { file, name, tests, callers } = flow;
  if (tests.length + callers.length > 0) {
    return (
      <Dialog
        title={t("cannotDelete", { name })}
        onClose={onClose}
        footer={
          <Button look="primary" onClick={onClose}>
            {t("common:close")}
          </Button>
        }
      >
        <p>{t("cannotDeleteHelp")}</p>
        <FlowCallers path={path} flow={flow} />
      </Dialog>
    );
  }
  const remove = async () => {
    onClose();
    const deleted = await attempt(() => call("flow.delete", { path, file }));
    if (deleted) onDeleted();
    await refresh(path);
  };
  return (
    <Dialog
      title={t("deleteTitle", { name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="danger" onClick={() => void remove()}>
            {t("deleteConfirm")}
          </Button>
        </>
      }
    >
      <p className="[overflow-wrap:anywhere]">{t("deleteHelp", { file })}</p>
    </Dialog>
  );
}
