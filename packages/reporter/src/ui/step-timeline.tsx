import type { StepReport } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { formatTime } from "./format.js";
import { StatusIcon } from "./status-icon.js";

interface StepTimelineProps {
  steps: readonly StepReport[];
  selected: number;
  onSelect(index: number): void;
}

export function StepTimeline({ steps, selected, onSelect }: StepTimelineProps) {
  const { t } = useTranslation();
  return (
    <section className="rounded border border-line bg-white p-3">
      <h3 className="mb-1 px-2 text-[13px] font-semibold">{t("steps")}</h3>
      {steps.length === 0 && (
        <p className="px-2 text-[13px] text-muted">{t("noSteps")}</p>
      )}
      <ol>
        {steps.map((step, index) => (
          <li key={`${step.line}:${step.column}`}>
            <button
              type="button"
              aria-current={index === selected ? "step" : undefined}
              onClick={() => onSelect(index)}
              className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-canvas aria-[current=step]:bg-accent-wash"
            >
              <StatusIcon status={step.status} />
              <span
                className={`min-w-0 flex-1 wrap-anywhere ${step.status === "skipped" ? "text-muted" : ""}`}
              >
                {index + 1}. {step.description}
              </span>
              {step.status !== "skipped" && (
                <span className="shrink-0 font-mono text-xs leading-5 text-muted">
                  {formatTime(step.durationMs)}
                </span>
              )}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
