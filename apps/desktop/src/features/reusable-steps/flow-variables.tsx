import type { Scalar } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { sentVariables } from "../../app/draft-model.js";
import type { FlowEditor, OpenDraft } from "../../app/drafts.js";
import { Input } from "../../components/ui/input.js";
import { Tick } from "../../components/ui/tick.js";

const shownValue = (value: Scalar | null | undefined) => String(value ?? "");

export function FlowVariables({
  editor,
  flow,
}: {
  editor: OpenDraft;
  flow: FlowEditor;
}) {
  const { t } = useTranslation("flows");
  const used = sentVariables(editor.draft.steps);
  const names = [...new Set([...Object.keys(flow.params), ...used])];
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-soft">{t("found")}</span>
      {names.length > 0 && (
        <ul aria-label={t("found")} className="flex flex-col gap-1.5">
          {names.map((name) => {
            const value = flow.params[name];
            const isSent = value !== undefined;
            return (
              <li key={name} className="flex flex-wrap items-center gap-2.5">
                <Tick
                  label={t("sentByTest", { name })}
                  checked={isSent}
                  onChange={(next) =>
                    flow.setParam(name, next ? null : undefined)
                  }
                />
                {isSent && (
                  <span className="min-w-0 flex-[0_1_260px]">
                    <Input
                      aria-label={t("defaultOf", { name })}
                      placeholder={t("defaultHint")}
                      value={shownValue(value)}
                      onChange={({ target }) =>
                        flow.setParam(name, target.value || null)
                      }
                    />
                  </span>
                )}
                {!used.includes(name) && (
                  <span className="text-muted text-xs">{t("unused")}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <span className="text-muted text-xs">{t("foundHelp")}</span>
    </div>
  );
}
