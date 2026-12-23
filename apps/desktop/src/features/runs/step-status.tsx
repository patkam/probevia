import { Check, LoaderCircle, Minus, X } from "lucide-react";
import { useTranslation } from "react-i18next";

export type StepState = "passed" | "failed" | "skipped" | "working" | "waiting";

export function StepStatus({ state }: { state: StepState }) {
  const { t } = useTranslation(["runs", "common"]);
  const label =
    state === "passed" || state === "failed"
      ? t(`common:${state}`)
      : t(`runs:${state}`);
  const icon = {
    passed: <Check size={16} strokeWidth={2.4} className="text-passed" />,
    failed: <X size={16} strokeWidth={2.4} className="text-failed" />,
    skipped: <Minus size={16} strokeWidth={2.4} className="text-muted" />,
    working: (
      <LoaderCircle
        size={16}
        strokeWidth={2.4}
        className="motion-safe:animate-spin text-accent"
      />
    ),
    waiting: (
      <span className="block size-2.5 rounded-full border-2 border-[#c9cdd6]" />
    ),
  }[state];
  return (
    <span
      role="img"
      aria-label={label}
      className="flex h-5 w-5.5 shrink-0 items-center justify-center"
    >
      {icon}
    </span>
  );
}
