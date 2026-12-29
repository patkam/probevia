import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDebugOf } from "../../app/debugging.js";
import { isCompleteStep, stepsIn } from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { DebugTrialContext } from "../inspector/locator-trial.js";
import { StepText } from "../tests/step-text.js";
import { AddStep } from "./add-step.js";
import { DebugPanel } from "./debug-panel.js";
import { useCallProblems } from "./flow-calls.js";
import { BrowserButtons, PointingSession } from "./pointing.js";
import { StepList } from "./step-list.js";
import { StepPanel } from "./step-panel.js";

export function canSave({ draft, changedOutside }: OpenDraft): boolean {
  return (
    !changedOutside &&
    draft.flow?.name.trim() !== "" &&
    draft.steps.some(({ phase }) => phase === "steps") &&
    draft.steps.every(({ step }) => isCompleteStep(step))
  );
}

function ChangedOutside({ editor }: { editor: OpenDraft }) {
  const { t } = useTranslation("editor");
  const attempt = useAttempt();
  const complete = canSave({ ...editor, changedOutside: false });
  return (
    <Notice tone="warning" title={t("changedOutside")}>
      <p>{t("changedOutsideHelp")}</p>
      <div className="flex flex-wrap gap-1.5 pt-1">
        <Button onClick={editor.discard}>{t("loadFile")}</Button>
        <Button
          look="danger"
          disabled={!complete}
          onClick={() => void attempt(() => editor.save(true))}
        >
          {t("overwrite")}
        </Button>
      </div>
    </Notice>
  );
}

function Unfinished({ editor }: { editor: OpenDraft }) {
  const { t } = useTranslation(["editor", "flows"]);
  const { draft, select } = editor;
  const unfinished = draft.steps.find(({ step }) => !isCompleteStep(step));
  if (unfinished) {
    return (
      <Notice tone="warning" title={t("cannotSave")}>
        <div>
          <Button size="small" onClick={() => select(unfinished.id)}>
            {t("showIncomplete")}
          </Button>
        </div>
      </Notice>
    );
  }
  if (draft.flow?.name.trim() === "") {
    return <Notice tone="warning" title={t("flows:needsName")} />;
  }
  return draft.steps.some(({ phase }) => phase === "steps") ? null : (
    <Notice
      tone="warning"
      title={t(draft.flow ? "flows:needsStep" : "needsStep")}
    />
  );
}

function CallProblems({ path, editor }: { path: string; editor: OpenDraft }) {
  const { t } = useTranslation("editor");
  const { draft, select } = editor;
  const problems = [...useCallProblems(path, draft)].filter(([{ step }]) =>
    isCompleteStep(step),
  );
  if (problems.length === 0) return null;
  return (
    <Notice tone="warning" title={t("useProblems")}>
      <ul className="flex flex-col gap-1">
        {problems.map(([{ id, phase, step }, { kind, names }]) => {
          const number =
            stepsIn(draft.steps, phase).findIndex((item) => item.id === id) + 1;
          return (
            <li key={id} className="flex flex-wrap items-center gap-2">
              <span className="[overflow-wrap:anywhere]">
                <StepText step={step} />
                {" · "}
                {t(`useProblem.${kind}`, { names: names.join(", ") })}
              </span>
              <Button size="small" onClick={() => select(id)}>
                {t("goToStep", { number })}
              </Button>
            </li>
          );
        })}
      </ul>
    </Notice>
  );
}

export function ReviewNotice({
  path,
  file,
  unsaved,
}: {
  path: string;
  file: string;
  unsaved: boolean;
}) {
  const { t } = useTranslation(["editor", "tests"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const reviewed = async () => {
    await call("test.markReviewed", { path, file });
    await refresh(path);
  };
  return (
    <Notice tone="warning" title={t("tests:needsReview")}>
      <p>{t("reviewHelp")}</p>
      <div className="pt-1">
        <Button
          size="small"
          disabled={unsaved}
          onClick={() => void attempt(reviewed)}
        >
          {t("reviewed")}
        </Button>
      </div>
    </Notice>
  );
}

export function StepEditor({
  path,
  editor,
  children,
}: {
  path: string;
  editor: OpenDraft;
  children?: ReactNode;
}) {
  const { draft, unsaved, changedOutside, addSteps } = editor;
  const selected = draft.steps.find(({ id }) => id === draft.selected);
  const debug = useDebugOf(path, editor);
  return (
    <DebugTrialContext
      value={debug.isOpen ? { canTry: debug.isWaiting } : undefined}
    >
      {changedOutside && <ChangedOutside editor={editor} />}
      {unsaved && <Unfinished editor={editor} />}
      <CallProblems path={path} editor={editor} />
      <div className="flex flex-wrap items-start gap-3.5">
        <div className="flex min-w-0 flex-[3_1_440px] flex-col gap-2">
          <StepList path={path} editor={editor} debug={debug} />
          <AddStep draft={draft} onAdd={(step) => addSteps([step])} />
          <BrowserButtons path={path} editor={editor} />
          {children}
        </div>
        <div className="flex min-w-[300px] flex-[2_1_320px] flex-col gap-3.5">
          <DebugPanel path={path} editor={editor} debug={debug} />
          <PointingSession path={path} editor={editor} />
          {selected && (
            <StepPanel path={path} item={selected} editor={editor} />
          )}
        </div>
      </div>
    </DebugTrialContext>
  );
}
