import { reportZipName } from "@probevia/core/file-names";
import type { RunResults } from "@probevia/protocol";
import { PoolRows, TestDetails, useRowTitle } from "@probevia/reporter/ui";
import type { TestReport } from "@probevia/schema";
import { Play } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useCall, useProjectQuery } from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import {
  type ShownTest,
  shownTest,
  useNavigation,
} from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { useOpenReport } from "../runs/run-table.js";
import { useStartRun } from "../runs/start-run.js";
import { StepStatus } from "../runs/step-status.js";
import { ExportButton } from "./export-button.js";
import { History } from "./history.js";
import { Outcome } from "./outcome.js";
import {
  ReportSourceProvider,
  type SaveHar,
  useSaveHar,
} from "./report-source.js";
import { UsedSpares } from "./used-spares.js";

const isSame = (one: ShownTest, other: ShownTest) =>
  one.file === other.file &&
  one.name === other.name &&
  one.browser === other.browser &&
  one.row === other.row;

function Header({
  path,
  run,
  test,
  saveHar,
}: {
  path: string;
  run: RunResults;
  test: TestReport;
  saveHar: SaveHar;
}) {
  const { t } = useTranslation(["results", "runs", "common", "report"]);
  const { go } = useNavigation();
  const format = useFormat();
  const openReport = useOpenReport();
  const start = useStartRun();
  const call = useCall();
  const current = useCurrentRun();
  const { data } = useProjectQuery("tests.list", { path });
  const rowTitle = useRowTitle();
  const { file, name, browser, network, session, row } = test;
  const { environment } = run.results;
  const written = data?.tests.find((item) => item.file === file);
  const about = [
    format.date(test.startedAt),
    environment ?? t("runs:noEnvironment"),
    [t(`common:browser.${browser}`), test.browserVersion]
      .filter(Boolean)
      .join(" "),
    t("took", { time: format.duration(test.durationMs) }),
  ];
  return (
    <>
      <PageHeader
        title={row ? `${name} · ${rowTitle(row)}` : name}
        above={
          <span className="flex min-w-0 items-center gap-1.5">
            <LinkButton onClick={() => go({ name: "runs" })}>
              {t("runs")}
            </LinkButton>
            <span aria-hidden>{"›"}</span>
            <span className="truncate">{about.join(" · ")}</span>
          </span>
        }
      >
        {network && (
          <Button onClick={() => saveHar(test)}>{t("saveHar")}</Button>
        )}
        <Button onClick={() => openReport(run.reportFile)}>
          {t("openReport")}
        </Button>
        <ExportButton
          name={reportZipName(run.results.tests, run.results.startedAt)}
          label={t("exportReport")}
          onSave={(to) =>
            call("run.export", { path, runId: run.results.id, to })
          }
        />
        <Button disabled={!written} onClick={() => go({ name: "test", file })}>
          {t("edit")}
        </Button>
        <Button
          look="primary"
          disabled={!written || current?.status === "running"}
          onClick={() =>
            written && start({ path, tests: [written], files: [file] })
          }
        >
          <Play size={14} fill="currentColor" aria-hidden />
          {t("again")}
        </Button>
      </PageHeader>
      {session && (
        <p className="text-muted text-xs [overflow-wrap:anywhere]">
          {t(`report:session.${session.state}`, { flow: session.flow })}
        </p>
      )}
      <PoolRows pools={test.pools} />
    </>
  );
}

function TestChoice({
  tests,
  shown,
  onChoose,
}: {
  tests: readonly TestReport[];
  shown: TestReport;
  onChoose(test: TestReport): void;
}) {
  const { t } = useTranslation(["results", "common"]);
  const rowTitle = useRowTitle();
  return (
    <Card className="max-h-48 shrink-0 overflow-y-auto">
      <ul aria-label={t("tests")}>
        {tests.map((test) => (
          <li key={JSON.stringify(shownTest(test))}>
            <button
              type="button"
              aria-pressed={test === shown}
              onClick={() => onChoose(test)}
              className="flex w-full items-start gap-2 border-hairline border-b px-2.5 py-1.5 text-left hover:bg-[#f0f1f3] aria-pressed:bg-accent-soft"
            >
              <StepStatus state={test.stopped ? "skipped" : test.status} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {test.name}
                {test.row && ` · ${rowTitle(test.row)}`}
              </span>
              <span className="shrink-0 text-muted text-xs">
                {t(`common:browser.${test.browser}`)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Result({
  path,
  run,
  asked,
}: {
  path: string;
  run: RunResults;
  asked: ShownTest | undefined;
}) {
  const { t } = useTranslation("results");
  const { results } = run;
  const { id, tests, capture, environment } = results;
  const { save, savedTo } = useSaveHar(path, id);
  const platform = usePlatform();
  const attempt = useAttempt();
  const [chosen, choose] = useState<ShownTest | undefined>(asked);
  const test = chosen
    ? tests.find((item) => isSame(shownTest(item), chosen))
    : (tests.find(({ status }) => status === "failed") ?? tests[0]);
  if (!test) {
    return <EmptyCard title={t("missingTest")}>{chosen?.name}</EmptyCard>;
  }
  const identity = shownTest(test);
  return (
    <ReportSourceProvider path={path} run={run} saveHar={save}>
      <Header path={path} run={run} test={test} saveHar={save} />
      {savedTo !== undefined && (
        <Notice tone="passed" title={t("harSaved")}>
          <LinkButton
            className="[overflow-wrap:anywhere]"
            title={t("showFile")}
            onClick={() => void attempt(() => platform.showInFolder(savedTo))}
          >
            {savedTo}
          </LinkButton>
        </Notice>
      )}
      {tests.length > 1 && (
        <TestChoice
          tests={tests}
          shown={test}
          onChoose={(next) => choose(shownTest(next))}
        />
      )}
      <div className="select-text">
        <TestDetails
          key={JSON.stringify(identity)}
          test={test}
          capture={capture}
          headless
          outcome={(controls) => (
            <>
              <Outcome
                path={path}
                test={test}
                environment={environment}
                capture={capture}
                controls={controls}
              />
              <UsedSpares path={path} test={test} />
            </>
          )}
          footer={<History path={path} runId={id} test={identity} />}
        />
      </div>
    </ReportSourceProvider>
  );
}

export function ResultPage({
  path,
  runId,
  shown,
}: {
  path: string;
  runId: string;
  shown: ShownTest | undefined;
}) {
  const { data, error } = useProjectQuery("run.results", { path, runId });
  if (error) return <FailureText error={error} />;
  return data ? <Result path={path} run={data} asked={shown} /> : null;
}
