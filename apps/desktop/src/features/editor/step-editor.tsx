import { useTranslation } from "react-i18next";
import { isCompleteStep, type OpenDraft } from "../../app/drafts.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { AddStep } from "./add-step.js";
import { BrowserButtons, PointingSession } from "./pointing.js";
import { StepList } from "./step-list.js";
import { StepPanel } from "./step-panel.js";

export function canSave({ draft, changedOutside }: OpenDraft): boolean {
  return (
    !changedOutside &&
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
  const { t } = useTranslation("editor");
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
  return draft.steps.some(({ phase }) => phase === "steps") ? null : (
    <Notice tone="warning" title={t("needsStep")} />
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
}: {
  path: string;
  editor: OpenDraft;
}) {
  const { draft, unsaved, changedOutside, addSteps } = editor;
  const selected = draft.steps.find(({ id }) => id === draft.selected);
  return (
    <>
      {changedOutside && <ChangedOutside editor={editor} />}
      {unsaved && <Unfinished editor={editor} />}
      <div className="flex flex-wrap items-start gap-3.5">
        <div className="flex min-w-0 flex-[3_1_440px] flex-col gap-2">
          <StepList path={path} editor={editor} />
          <AddStep onAdd={(step) => addSteps([step])} />
          <BrowserButtons path={path} editor={editor} />
        </div>
        <div className="flex min-w-[300px] flex-[2_1_320px] flex-col gap-3.5">
          <PointingSession path={path} editor={editor} />
          {selected && (
            <StepPanel path={path} item={selected} editor={editor} />
          )}
        </div>
      </div>
    </>
  );
}
