import { Check, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useEngine } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";

interface Export {
  to: string;
  state: "saving" | "saved";
  done?: number;
  total?: number;
}

const nameOf = (path: string) => path.split(/[\\/]/).at(-1);

export function ExportButton({
  name,
  label,
  size,
  look,
  disabled = false,
  onSave,
}: {
  name: string;
  label: string;
  size?: "small";
  look?: "primary";
  disabled?: boolean;
  onSave(to: string): Promise<unknown>;
}) {
  const { t } = useTranslation("results");
  const { onEvent } = useEngine();
  const platform = usePlatform();
  const attempt = useAttempt();
  const [file, setFile] = useState<Export>();

  useEffect(
    () =>
      onEvent((event) => {
        if (event.type !== "exportProgress") return;
        const { to, done, total } = event;
        setFile((shown) =>
          shown?.to === to && shown.state === "saving"
            ? { ...shown, done, total }
            : shown,
        );
      }),
    [onEvent],
  );

  const save = () =>
    attempt(async () => {
      const to = await platform.pickSaveFile(name);
      if (to === undefined) return;
      setFile({ to, state: "saving" });
      try {
        await onSave(to);
        setFile({ to, state: "saved" });
      } catch (error) {
        setFile(undefined);
        throw error;
      }
    });

  const { done, total = 0 } = file ?? {};
  const saved = file?.state === "saved" && (
    <Button
      size={size}
      title={t("showFile")}
      className="max-w-full"
      onClick={() => void attempt(() => platform.showInFolder(file.to))}
    >
      <Check size={14} aria-hidden className="shrink-0 text-passed" />
      <span className="truncate">{t("saved", { name: nameOf(file.to) })}</span>
    </Button>
  );
  return (
    <span role="status" className="contents">
      {saved || (
        <Button
          size={size}
          look={look}
          disabled={disabled || file !== undefined}
          onClick={save}
        >
          <Download size={14} aria-hidden />
          {file === undefined && label}
          {file !== undefined &&
            (done === undefined || total < 2
              ? t("saving")
              : t("savingPart", { done, total }))}
        </Button>
      )}
    </span>
  );
}
