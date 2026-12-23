import type { StepReport } from "@probevia/schema";
import { Check, Minus, X } from "lucide-react";
import { useTranslation } from "react-i18next";

const looks = {
  passed: { Icon: Check, color: "text-passed" },
  failed: { Icon: X, color: "text-failed" },
  skipped: { Icon: Minus, color: "text-muted" },
};

export function StatusIcon({ status }: { status: StepReport["status"] }) {
  const { t } = useTranslation("report");
  const { Icon, color } = looks[status];
  return (
    <span className={`mt-0.5 shrink-0 ${color}`}>
      <Icon size={16} strokeWidth={2.5} aria-hidden />
      <span className="sr-only">{t(status)}</span>
    </span>
  );
}
