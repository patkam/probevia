import type { StepPhase, TestSummary } from "@probevia/protocol";
import { Play, Tags } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { EnvironmentSelect } from "../runs/environment.js";
import { useStartRun } from "../runs/start-run.js";
import { EditTestDialog } from "./edit-test-dialog.js";
import { sortedUnique } from "./filter-tests.js";
import { StepText } from "./step-text.js";
import { TestDescription } from "./tests-page.js";

const phases: readonly StepPhase[] = ["beforeEach", "steps", "afterEach"];

function Steps({ steps }: { steps: NonNullable<TestSummary["steps"]> }) {
  const { t } = useTranslation("tests");
  const parts = phases
    .map((phase) => ({
      phase,
      steps: steps.filter((step) => step.phase === phase),
    }))
    .filter((part) => part.steps.length > 0);
  return parts.map((part) => (
    <Card key={part.phase} className="overflow-hidden">
      {parts.length > 1 && (
        <h2 className="border-line border-b bg-[#f4f5f6] px-3.5 py-1.5 text-muted text-xs">
          {t(`phase.${part.phase}`)}
        </h2>
      )}
      <ol>
        {part.steps.map(({ step }, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is read-only
            key={index}
            className="flex gap-2.5 border-hairline border-b px-3.5 py-2 last:border-b-0"
          >
            <span className="w-5.5 shrink-0 text-muted">{index + 1}</span>
            <span className="min-w-0 select-text [overflow-wrap:anywhere]">
              <StepText step={step} />
            </span>
          </li>
        ))}
      </ol>
    </Card>
  ));
}

function TestDetails({
  path,
  test,
  suites,
}: {
  path: string;
  test: TestSummary;
  suites: readonly string[];
}) {
  const { t } = useTranslation("tests");
  const start = useStartRun();
  const run = useCurrentRun();
  const [editing, setEditing] = useState(false);
  const { file, name, tags, steps } = test;
  return (
    <>
      <PageHeader title={name} above={<Above file={file} />}>
        <Button onClick={() => setEditing(true)}>
          <Tags size={14} aria-hidden />
          {t("editTitle")}
        </Button>
        <EnvironmentSelect path={path} />
        <Button
          look="primary"
          disabled={run?.status === "running"}
          onClick={() => start({ path, tests: [test], files: [file] })}
        >
          <Play size={14} fill="currentColor" aria-hidden />
          {t("runThis")}
        </Button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-1.5 text-muted text-xs">
        <TestDescription test={test} />
        {tags.map((tag) => (
          <Chip key={tag}>{`#${tag}`}</Chip>
        ))}
      </div>
      {test.runsCommands && (
        <Notice tone="warning" title={t("runsCommandsTitle")}>
          {t("runsCommandsHelp")}
        </Notice>
      )}
      {steps ? (
        <>
          <Steps steps={steps} />
          <p className="text-muted text-xs">{t("editorLater")}</p>
        </>
      ) : (
        <Card className="p-3.5">{t("typescriptView", { file })}</Card>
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

export function TestPage({ path, file }: { path: string; file: string }) {
  const { t } = useTranslation(["tests", "later"]);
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
          <Button onClick={() => go({ name: "tests" })}>
            {t("later:seeTests")}
          </Button>
        }
      >
        <span className="font-mono">{file}</span>
      </EmptyCard>
    );
  }
  return <TestDetails path={path} test={test} suites={suites} />;
}
