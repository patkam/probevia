import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUpdates } from "../../app/updates.js";
import { Button } from "../../components/ui/button.js";
import { UpdateDialog } from "./update-dialog.js";

export function UpdateButton({ className }: { className?: string }) {
  const { t } = useTranslation("settings");
  const { state } = useUpdates();
  const [isOpen, setOpen] = useState(false);
  if (!("found" in state)) return null;
  const { found } = state;
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <Download size={14} aria-hidden />
        {t("updates.to", { version: found.version })}
      </Button>
      {isOpen && (
        <UpdateDialog
          found={found}
          state={state}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
