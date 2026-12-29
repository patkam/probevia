import type { Step } from "@probevia/schema";
import { Plus } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import {
  type Draft,
  placeForNewSteps,
  stepsIn,
} from "../../app/draft-model.js";
import { Button } from "../../components/ui/button.js";
import { Menu, MenuItem } from "../../components/ui/menu.js";
import { groupNames, kindGroups, newStep } from "./step-kinds.js";

function usePlaceText(draft: Draft): string | undefined {
  const { t } = useTranslation(["editor", "tests"]);
  const { phase, after } = placeForNewSteps(draft);
  const steps = stepsIn(draft.steps, phase);
  if (steps.length === 0) return undefined;
  if (!after) return t("addsAtEnd");
  const number = steps.indexOf(after) + 1;
  return phase === "steps"
    ? t("addsAfter", { number })
    : t("addsAfterIn", { number, phase: t(`tests:phase.${phase}`) });
}

export function AddStep({
  draft,
  onAdd,
}: {
  draft: Draft;
  onAdd(step: Step): void;
}) {
  const { t } = useTranslation("editor");
  const placeId = useId();
  const place = usePlaceText(draft);
  return (
    <fieldset
      aria-label={t("addStep")}
      aria-describedby={place && placeId}
      className="flex flex-wrap gap-1.5"
    >
      {place && (
        <p id={placeId} className="w-full text-muted text-xs">
          {place}
        </p>
      )}
      {groupNames.map((group) => {
        const kinds = kindGroups[group];
        const [only] = kinds;
        const label = (
          <>
            <Plus size={12} aria-hidden />
            {t(`group.${group}`)}
          </>
        );
        return kinds.length === 1 ? (
          <Button key={group} size="small" onClick={() => onAdd(newStep(only))}>
            {label}
          </Button>
        ) : (
          <Menu key={group} trigger={<Button size="small">{label}</Button>}>
            {kinds.map((kind) => (
              <MenuItem key={kind} onClick={() => onAdd(newStep(kind))}>
                {t(`kind.${kind}`)}
              </MenuItem>
            ))}
          </Menu>
        );
      })}
    </fieldset>
  );
}
