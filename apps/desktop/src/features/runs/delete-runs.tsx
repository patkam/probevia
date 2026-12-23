import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Select } from "../../components/ui/select.js";
import { daysAgo } from "./days.js";

const ages = ["90", "30", "7", "all"] as const;

type Age = (typeof ages)[number];

export function DeleteRunsDialog({
  path,
  onClose,
}: {
  path: string;
  onClose(): void;
}) {
  const { t } = useTranslation(["runs", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const [age, setAge] = useState<Age>("30");
  const [deleting, setDeleting] = useState(false);
  const limits = age === "all" ? {} : { before: daysAgo(Number(age)) };
  const { data } = useProjectQuery("project.runs", {
    path,
    limit: 1,
    ...(limits.before === undefined ? {} : { to: limits.before }),
  });
  const count = data?.total ?? 0;
  const remove = async () => {
    setDeleting(true);
    const done = await attempt(() => call("runs.delete", { path, ...limits }));
    await refresh(path);
    setDeleting(false);
    if (done) onClose();
  };
  return (
    <Dialog
      title={t("deleteOld")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="danger"
            disabled={count === 0 || deleting}
            onClick={remove}
          >
            {t("deleteCount", { count })}
          </Button>
        </>
      }
    >
      <Select<Age>
        label={t("deleteWhich")}
        value={age}
        options={ages.map((value) => ({ value, label: t(`age.${value}`) }))}
        onChange={setAge}
      />
      <p className="text-soft">{data && t("deleteHelp", { count })}</p>
    </Dialog>
  );
}
