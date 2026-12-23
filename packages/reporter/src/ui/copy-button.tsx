import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const shownMs = 2000;

function copyWithSelection(text: string): boolean {
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  const focused = document.activeElement;
  document.body.append(area);
  area.focus();
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (focused instanceof HTMLElement) focused.focus();
  return copied;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithSelection(text);
  }
}

export const buttonClass =
  "min-h-6 shrink-0 rounded border border-line bg-white px-2.5 text-xs text-soft hover:bg-canvas";

export function CopyButton({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<"copied" | "copyFailed">();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), shownMs);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <button
      type="button"
      aria-live="polite"
      onClick={async () =>
        setResult((await copyText(text)) ? "copied" : "copyFailed")
      }
      className={buttonClass}
    >
      {result ? t(result) : label}
    </button>
  );
}
