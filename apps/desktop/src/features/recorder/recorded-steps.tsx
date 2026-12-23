import type { Step } from "@probevia/schema";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Thumbnail } from "../inspector/thumbnail.js";
import { StepText } from "../tests/step-text.js";

function RecordedStep({
  path,
  step,
  index,
}: {
  path: string;
  step: Step;
  index: number;
}) {
  const { t } = useTranslation("recorder");
  const call = useCall();
  const attempt = useAttempt();
  const number = index + 1;
  return (
    <li className="flex items-center gap-2.5 border-hairline border-b px-3.5 py-2 last:border-b-0">
      <span className="w-5.5 shrink-0 text-muted">{number}</span>
      <span className="min-w-0 flex-1 select-text [overflow-wrap:anywhere]">
        <StepText step={step} />
      </span>
      {step.thumbnail && (
        <Thumbnail
          path={path}
          file={step.thumbnail}
          label={t("picture", { number })}
        />
      )}
      <Button
        look="quiet"
        size="small"
        aria-label={t("removeStep", { number })}
        onClick={() => void attempt(() => call("record.remove", { index }))}
      >
        <Trash2 size={14} aria-hidden />
      </Button>
    </li>
  );
}

export function RecordedSteps({
  path,
  steps,
}: {
  path: string;
  steps: readonly Step[];
}) {
  const { t } = useTranslation("recorder");
  return (
    <Card className="overflow-hidden">
      <h2 className="border-line border-b bg-[#f4f5f6] px-3.5 py-1.5 text-muted text-xs">
        {t("steps")}
      </h2>
      {steps.length === 0 ? (
        <p className="px-3.5 py-3 text-muted">{t("stepsEmpty")}</p>
      ) : (
        <ol aria-label={t("steps")}>
          {steps.map((step, index) => (
            <RecordedStep
              // biome-ignore lint/suspicious/noArrayIndexKey: a recorded step has no other identity
              key={index}
              path={path}
              step={step}
              index={index}
            />
          ))}
        </ol>
      )}
    </Card>
  );
}
