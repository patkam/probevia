import type { FlowSummary } from "@probevia/protocol";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { newFlowFile } from "../../app/draft-model.js";
import { type OpenDraft, useDraft } from "../../app/drafts.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Tick } from "../../components/ui/tick.js";
import { TextField } from "../editor/fields.js";
import { canSave, StepEditor } from "../editor/step-editor.js";
import { UndoButtons } from "../editor/undo.js";
import { StepText } from "../tests/step-text.js";
import { DeleteFlowDialog } from "./delete-flow-dialog.js";
import { FlowCallers } from "./flow-callers.js";
import { FlowVariables } from "./flow-variables.js";

function KeepLogin({
  path,
  flow,
  version,
}: {
  path: string;
  flow: FlowSummary;
  version: string;
}) {
  const { t } = useTranslation("flows");
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { file, keepSession } = flow;
  const change = async (keep: boolean) => {
    await attempt(() =>
      call("flow.keepSession", { path, file, version, keep }),
    );
    await refresh(path);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Tick
        label={t("keepLogin")}
        checked={keepSession}
        onChange={(keep) => void change(keep)}
      />
      <span className="text-muted text-xs">{t("keepLoginHelp")}</span>
    </div>
  );
}

function FlowView({
  path,
  flow,
  editor,
}: {
  path: string;
  flow: FlowSummary;
  editor: OpenDraft;
}) {
  const { t } = useTranslation("flows");
  const { go } = useNavigation();
  const { file, name, params, steps, tests } = flow;
  const names = Object.keys(params);
  return (
    <Card aria-label={name} className="flex flex-col">
      <div className="flex items-center justify-between gap-2 border-line border-b px-3.5 py-3">
        <div className="min-w-0">
          <h2 className="select-text font-semibold text-sm [overflow-wrap:anywhere]">
            {name}
          </h2>
          <p className="text-muted text-xs">
            {t("usedIn", { count: tests.length })}
            {" · "}
            {names.length > 0
              ? t("variables", { names: names.join(", ") })
              : t("noVariables")}
          </p>
        </div>
        <Button
          size="small"
          onClick={() => go({ name: "reusableSteps", file, editing: true })}
        >
          {t("edit")}
        </Button>
      </div>
      <ol aria-label={t("steps", { count: steps.length })}>
        {steps.map((step, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is read-only
            key={index}
            className="flex gap-2.5 border-hairline border-b px-3.5 py-2"
          >
            <span className="w-5.5 shrink-0 text-muted">{index + 1}</span>
            <span className="min-w-0 select-text [overflow-wrap:anywhere]">
              <StepText step={step} />
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3 px-3.5 py-3">
        <KeepLogin path={path} flow={flow} version={editor.opened.version} />
        <FlowCallers path={path} flow={flow} />
      </div>
    </Card>
  );
}

function EditBar({
  path,
  flow,
  editor,
  onSaved,
}: {
  path: string;
  flow: FlowSummary | undefined;
  editor: OpenDraft;
  onSaved(file: string): void;
}) {
  const { t } = useTranslation(["flows", "editor", "common"]);
  const { go } = useNavigation();
  const attempt = useAttempt();
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const count = flow?.tests.length ?? 0;
  const view = () =>
    go({ name: "reusableSteps", ...(flow ? { file: flow.file } : {}) });
  const save = async () => {
    setSaving(true);
    await attempt(async () => onSaved(await editor.save()));
    setSaving(false);
  };
  return (
    <Card className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
      <Button
        look="primary"
        disabled={!editor.unsaved || !canSave(editor) || saving}
        onClick={() => void save()}
      >
        {t("common:save")}
      </Button>
      <Button
        onClick={() => {
          editor.discard();
          view();
        }}
      >
        {t("common:cancel")}
      </Button>
      <span className="min-w-0 flex-1 text-muted text-xs">
        {count > 0 ? t("saveNote", { count }) : t("saveNoteNone")}
      </span>
      {flow && (
        <Button look="danger" onClick={() => setDeleting(true)}>
          {t("delete")}
        </Button>
      )}
      {flow && deleting && (
        <DeleteFlowDialog
          path={path}
          flow={flow}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            editor.discard();
            go({ name: "reusableSteps" });
          }}
        />
      )}
    </Card>
  );
}

function FlowForm({
  path,
  flow,
  editor,
  onSaved,
}: {
  path: string;
  flow: FlowSummary | undefined;
  editor: OpenDraft;
  onSaved(file: string): void;
}) {
  const { t } = useTranslation("flows");
  if (!editor.flow) return null;
  return (
    <>
      <Card className="flex flex-col gap-3 px-3.5 py-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-[1_1_260px]">
            <TextField
              label={t("name")}
              value={editor.flow.name}
              required
              onChange={editor.flow.rename}
            />
          </div>
          <UndoButtons editor={editor} />
        </div>
        <FlowVariables editor={editor} flow={editor.flow} />
      </Card>
      <StepEditor path={path} editor={editor} />
      <EditBar path={path} flow={flow} editor={editor} onSaved={onSaved} />
    </>
  );
}

export function FlowDetails({
  path,
  file,
  flow,
  line,
  editing,
  isSaved,
  onSaved,
}: {
  path: string;
  file: string;
  flow: FlowSummary | undefined;
  line: number | undefined;
  editing: boolean;
  isSaved: boolean;
  onSaved(file: string): void;
}) {
  const { t } = useTranslation("flows");
  const editor = useDraft(path, file);
  const [wantedLine, setWantedLine] = useState(line);
  useEffect(() => {
    if (wantedLine === undefined || editor.state !== "ready") return;
    editor.selectLine(wantedLine);
    setWantedLine(undefined);
  }, [wantedLine, editor]);
  if (editor.state === "failed") return <FailureText error={editor.error} />;
  if (editor.state !== "ready") return null;
  if (editing || editor.unsaved || file === newFlowFile) {
    return (
      <FlowForm path={path} flow={flow} editor={editor} onSaved={onSaved} />
    );
  }
  if (!flow) return null;
  const count = flow.tests.length;
  return (
    <>
      {isSaved && (
        <Notice
          tone="passed"
          title={count > 0 ? t("savedNote", { count }) : t("savedNoteNone")}
        />
      )}
      <FlowView path={path} flow={flow} editor={editor} />
    </>
  );
}
