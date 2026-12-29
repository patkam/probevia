import type { TestSummary } from "@probevia/protocol";
import { Pencil, Play, StepForward } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { stepPlaceAt } from "../../app/debug-model.js";
import { useDebugging } from "../../app/debugging.js";
import { useDraft } from "../../app/drafts.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { type Inspection, useNavigation } from "../../app/navigation.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { useStartDebugging } from "../editor/debug-panel.js";
import { canSave, ReviewNotice, StepEditor } from "../editor/step-editor.js";
import { UndoButtons } from "../editor/undo.js";
import { EnvironmentSelect } from "../runs/environment.js";
import { useStartRun } from "../runs/start-run.js";
import { EditTestDialog } from "./edit-test-dialog.js";
import { ExportTestsButton } from "./export-tests.js";
import { sortedUnique } from "./filter-tests.js";
import { TestActions } from "./test-actions.js";
import { TestDataPanel } from "./test-data.js";
import { TestDescription } from "./tests-page.js";

function TypeScriptTest({ file, source }: { file: string; source: string }) {
  const { t } = useTranslation("tests");
  return (
    <>
      <Notice tone="warning" title={t("typescriptView", { file })} />
      <Card className="overflow-x-auto p-3.5">
        <pre className="select-text font-mono text-xs">{source}</pre>
      </Card>
    </>
  );
}

function TestDetails({
  path,
  test,
  suites,
  line,
  dataRow,
  inspect,
}: {
  path: string;
  test: TestSummary;
  suites: readonly string[];
  line: number | undefined;
  dataRow: number | undefined;
  inspect: Inspection | undefined;
}) {
  const { t } = useTranslation(["tests", "editor", "layout"]);
  const start = useStartRun();
  const attempt = useAttempt();
  const run = useCurrentRun();
  const startDebugging = useStartDebugging(path, test, dataRow);
  const { debug } = useDebugging().current;
  const isDebugging =
    debug !== undefined && debug.status !== "done" && debug.status !== "closed";
  const [editing, setEditing] = useState(false);
  const { file, name, tags } = test;
  const editor = useDraft(path, file);
  const isReady = editor.state === "ready";
  const [wantedLine, setWantedLine] = useState(line);
  useEffect(() => {
    if (wantedLine === undefined || editor.state !== "ready") return;
    editor.selectLine(wantedLine);
    setWantedLine(undefined);
    if (!inspect) return;
    const { environment, stopsBefore } = inspect;
    const place = stepPlaceAt(editor.opened.steps, wantedLine);
    startDebugging(editor.draft.steps, {
      environment,
      breakpoints: stopsBefore && place ? [place] : [],
    });
  }, [wantedLine, editor, inspect, startDebugging]);
  const unsaved = isReady && editor.unsaved;
  const savable = isReady && canSave(editor);
  const save = () => attempt(async () => isReady && editor.save());
  const runTest = async () => {
    if (unsaved && !(await save())) return;
    start({ path, tests: [test], files: [file] });
  };
  const cannotStart =
    run?.status === "running" || isDebugging || (unsaved && !savable);
  const runByStep = async () => {
    if (!isReady || (unsaved && !(await save()))) return;
    startDebugging(editor.draft.steps);
  };
  return (
    <>
      <PageHeader title={name} above={<Above file={file} />}>
        <Button
          disabled={unsaved}
          title={unsaved ? t("editor:saveFirst") : undefined}
          onClick={() => setEditing(true)}
        >
          <Pencil size={14} aria-hidden />
          {t("editTitle")}
        </Button>
        <TestActions
          path={path}
          test={test}
          unsaved={unsaved}
          busy={isDebugging}
        />
        <ExportTestsButton path={path} only={test} unsaved={unsaved} />
        {isReady && <UndoButtons editor={editor} />}
        <EnvironmentSelect path={path} />
        {isReady && (
          <Button disabled={!unsaved || !savable} onClick={() => void save()}>
            {t(unsaved ? "editor:save" : "editor:saved")}
          </Button>
        )}
        {isReady && (
          <Button disabled={cannotStart} onClick={() => void runByStep()}>
            <StepForward size={14} aria-hidden />
            {t("editor:runByStep")}
          </Button>
        )}
        <Button
          look="primary"
          disabled={cannotStart}
          onClick={() => void runTest()}
        >
          <Play size={14} fill="currentColor" aria-hidden />
          {t(unsaved ? "editor:saveAndRun" : "runThis")}
        </Button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-1.5 text-muted text-xs">
        <TestDescription
          test={test}
          steps={isReady ? editor.draft.steps : undefined}
        />
        {tags.map((tag) => (
          <Chip key={tag}>{`#${tag}`}</Chip>
        ))}
        {unsaved && <Chip tone="warning">{t("editor:unsaved")}</Chip>}
      </div>
      {test.needsReview && (
        <ReviewNotice path={path} file={file} unsaved={unsaved} />
      )}
      {test.runsCommands && (
        <Notice tone="warning" title={t("runsCommandsTitle")}>
          {t("runsCommandsHelp")}
        </Notice>
      )}
      {editor.state === "failed" && <FailureText error={editor.error} />}
      {editor.state === "typescript" && (
        <TypeScriptTest file={file} source={editor.source} />
      )}
      {isReady && (
        <StepEditor path={path} editor={editor}>
          <TestDataPanel
            path={path}
            file={file}
            data={editor.data}
            shownRow={dataRow}
          />
        </StepEditor>
      )}
      {editing && (
        <EditTestDialog
          path={path}
          test={test}
          suites={suites}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

function Above({ file }: { file: string }) {
  const { t } = useTranslation("layout");
  const { go } = useNavigation();
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <LinkButton onClick={() => go({ name: "tests" })}>
        {t("tests")}
      </LinkButton>
      <span aria-hidden>{"›"}</span>
      <span className="truncate font-mono">{file}</span>
    </span>
  );
}

export function TestPage({
  path,
  file,
  line,
  dataRow,
  inspect,
}: {
  path: string;
  file: string;
  line?: number | undefined;
  dataRow?: number | undefined;
  inspect?: Inspection | undefined;
}) {
  const { t } = useTranslation("tests");
  const { go } = useNavigation();
  const { data, error } = useProjectQuery("tests.list", { path });
  if (error) return <FailureText error={error} />;
  if (!data) return null;
  const test = data.tests.find((item) => item.file === file);
  const suites = sortedUnique(data.tests.map(({ suite }) => suite));
  if (!test) {
    return (
      <EmptyCard
        title={t("notFound")}
        actions={
          <Button onClick={() => go({ name: "tests" })}>{t("seeTests")}</Button>
        }
      >
        <span className="font-mono">{file}</span>
      </EmptyCard>
    );
  }
  return (
    <TestDetails
      path={path}
      test={test}
      suites={suites}
      line={line}
      dataRow={dataRow}
      inspect={inspect}
    />
  );
}
