import type { StepPhase } from "@probevia/protocol";
import type { Step } from "@probevia/schema";
import { useQuery } from "@tanstack/react-query";
import { Crosshair } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type DraftStep,
  isCompleteStep,
  phases,
  stepsIn,
} from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Select } from "../../components/ui/select.js";
import { Thumbnail } from "../inspector/thumbnail.js";
import { ActionFields, useDurationCheck } from "./action-fields.js";
import { TextField } from "./fields.js";
import { usePointing } from "./pointing.js";
import {
  changeKind,
  kindOf,
  locatorOf,
  newStep,
  type StepKind,
  stepKinds,
  withTimeout,
} from "./step-kinds.js";
import { lastDownload, latestFile } from "./used-variables.js";
import { useVariableStates, VariableStates } from "./variable-states.js";

function StepYaml({ step }: { step: Step }) {
  const { t } = useTranslation("editor");
  const call = useCall();
  const [open, setOpen] = useState(false);
  const complete = isCompleteStep(step);
  const { data } = useQuery({
    queryKey: ["step.yaml", step],
    queryFn: () => call("step.yaml", { step }),
    enabled: open && complete,
  });
  return (
    <div className="flex flex-col items-start gap-1.5 border-hairline border-t pt-2.5">
      <LinkButton aria-expanded={open} onClick={() => setOpen(!open)}>
        {t(open ? "hideYaml" : "showYaml")}
      </LinkButton>
      {open && (
        <pre className="w-full select-text overflow-x-auto rounded bg-canvas p-2 font-mono text-xs">
          {complete ? data?.text : t("yamlIncomplete")}
        </pre>
      )}
    </div>
  );
}

export function StepPanel({
  path,
  item,
  editor,
}: {
  path: string;
  item: DraftStep;
  editor: OpenDraft;
}) {
  const { t } = useTranslation(["editor", "tests"]);
  const { draft, opened, addStepBefore, changeStep, changePhase } = editor;
  const { id, phase, step } = item;
  const kind = kindOf(step);
  const number = stepsIn(draft.steps, phase).indexOf(item) + 1;
  const { data: settings } = useProjectQuery("project.settings", { path });
  const checkDuration = useDurationCheck();
  const readVariable = useVariableStates(path, editor)(item);
  const { isBusy, isRecording, pointForSelected } = usePointing(path, editor);
  const lacksDownload =
    "file" in step &&
    step.file.path === latestFile &&
    readVariable(lastDownload)?.kind === "missing";
  const change = (next: Step) => changeStep(id, next);
  return (
    <Card aria-label={t("stepForm")} className="flex flex-col gap-3.5 p-3.5">
      <h2 className="text-muted text-xs">
        {t("stepNumber", { number })}
        {phase !== "steps" && ` · ${t(`tests:phase.${phase}`)}`}
      </h2>
      <div className="flex flex-col gap-1.5">
        <span aria-hidden className="text-soft">
          {t("action")}
        </span>
        <Select<StepKind>
          label={t("action")}
          value={kind}
          options={stepKinds.map((value) => ({
            value,
            label: t(`kind.${value}`),
          }))}
          onChange={(next) => change(changeKind(step, next))}
        />
      </div>
      {locatorOf(step) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {step.thumbnail && (
            <Thumbnail
              path={path}
              file={step.thumbnail}
              label={t("elementPicture")}
            />
          )}
          <Button
            size="small"
            disabled={isBusy || isRecording}
            onClick={() => void pointForSelected()}
          >
            <Crosshair size={12} aria-hidden />
            {t("pointForStep")}
          </Button>
        </div>
      )}
      {lacksDownload && (
        <Notice tone="warning" title={t("noDownload")}>
          <p>{t("noDownloadHelp")}</p>
          <div className="pt-1">
            <Button
              size="small"
              onClick={() => addStepBefore(id, newStep("download"))}
            >
              {t("addDownload")}
            </Button>
          </div>
        </Notice>
      )}
      <VariableStates value={readVariable}>
        <ActionFields
          key={`${id}:${kind}`}
          path={path}
          file={opened.file}
          step={step}
          onChange={change}
        />
      </VariableStates>
      {kind !== "waitTime" && (
        <TextField
          label={t("timeout")}
          value={step.timeout ?? ""}
          placeholder={settings?.timeout}
          help={t("timeoutHelp")}
          check={checkDuration}
          onChange={(timeout) => change(withTimeout(step, timeout))}
        />
      )}
      {!draft.flow && (
        <div className="flex flex-col gap-1.5">
          <span aria-hidden className="text-soft">
            {t("phase")}
          </span>
          <Select<StepPhase>
            label={t("phase")}
            value={phase}
            options={phases.map((value) => ({
              value,
              label: t(`tests:phase.${value}`),
            }))}
            onChange={(next) => changePhase(id, next)}
          />
        </div>
      )}
      <StepYaml step={step} />
    </Card>
  );
}
