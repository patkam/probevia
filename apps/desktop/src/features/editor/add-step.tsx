import type { Step } from "@probevia/schema";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { Menu, MenuItem } from "../../components/ui/menu.js";
import { groupNames, kindGroups, newStep } from "./step-kinds.js";

export function AddStep({ onAdd }: { onAdd(step: Step): void }) {
  const { t } = useTranslation("editor");
  return (
    <fieldset aria-label={t("addStep")} className="flex flex-wrap gap-1.5">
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
