import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Input } from "../../components/ui/input.js";

export function SecretDialog({
  path,
  name,
  onClose,
}: {
  path: string;
  name: string;
  onClose(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const id = useId();
  const [value, setValue] = useState("");
  const save = () =>
    attempt(async () => {
      await call("secret.save", { path, name, value });
      await refresh(path);
      onClose();
    });
  return (
    <Dialog
      title={t("setSecret", { name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            type="submit"
            form={id}
            disabled={value === ""}
          >
            {t("common:save")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          type="password"
          aria-label={t("secretValue", { name })}
          value={value}
          onChange={({ target }) => setValue(target.value)}
        />
        <p className="text-soft">{t("secretDialogHelp")}</p>
      </form>
    </Dialog>
  );
}
