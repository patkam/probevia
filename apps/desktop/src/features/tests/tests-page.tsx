import type { TestSummary } from "@probevia/protocol";
import { browserSchema } from "@probevia/schema";
import { Pencil, Play } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCurrentRun } from "../../app/current-run.js";
import { useUnsavedTests } from "../../app/drafts.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText, ProblemList } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useNavigation } from "../../app/navigation.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip, ChipButton } from "../../components/ui/chip.js";
import { Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Select } from "../../components/ui/select.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { EnvironmentSelect } from "../runs/environment.js";
import { useStartRun } from "../runs/start-run.js";
import { EditTestDialog } from "./edit-test-dialog.js";
import { ExportTestsButton } from "./export-tests.js";
import { filterTests, sortedUnique, type TestFilters } from "./filter-tests.js";
import { ImportTests } from "./import-tests.js";
import { RunAllButton } from "./run-all-button.js";
import { RunFailedButton } from "./run-failed-button.js";
import { TestActions } from "./test-actions.js";

const everything = "*";
const noFilters: TestFilters = { search: "" };

export function TestDescription({
  test,
  steps = test.steps,
}: {
  test: TestSummary;
  steps?: readonly unknown[] | undefined;
}) {
  const { t } = useTranslation("tests");
  const { needsReview, runsCommands } = test;
  const notes = [
    steps ? t("steps", { count: steps.length }) : t("typescript"),
    ...(needsReview ? [t("needsReview")] : []),
    ...(runsCommands ? [t("runsCommands")] : []),
  ];
  return notes.join(" · ");
}

function LastResult({ test }: { test: TestSummary }) {
  const { t } = useTranslation();
  const format = useFormat();
  const { lastResult } = test;
  if (!lastResult) return <Chip>{t("neverRun")}</Chip>;
  return (
    <>
      <Chip tone={lastResult.status}>{t(lastResult.status)}</Chip>
      <div className="text-muted text-xs">
        {format.ago(lastResult.startedAt)}
      </div>
    </>
  );
}

function TestRow({
  path,
  test,
  unsaved,
  onEdit,
}: {
  path: string;
  test: TestSummary;
  unsaved: boolean;
  onEdit(): void;
}) {
  const { t } = useTranslation(["tests", "common", "editor"]);
  const { go } = useNavigation();
  const start = useStartRun();
  const run = useCurrentRun();
  const { name, file, browsers, tags } = test;
  const open = () => go({ name: "test", file });
  return (
    <tr>
      <Cell>
        <LinkButton
          className="font-medium [overflow-wrap:anywhere]"
          onClick={open}
        >
          {name}
        </LinkButton>
        {unsaved && (
          <>
            {" "}
            <Chip tone="warning">{t("editor:unsaved")}</Chip>
          </>
        )}
        <div className="text-muted text-xs">
          <TestDescription test={test} />
        </div>
      </Cell>
      <Cell>
        {browsers.map((browser) => t(`common:browser.${browser}`)).join(", ")}
      </Cell>
      <Cell>
        <span className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <Chip key={tag}>{`#${tag}`}</Chip>
          ))}
        </span>
      </Cell>
      <Cell>
        <LastResult test={test} />
      </Cell>
      <Cell>
        <span className="flex justify-end gap-1.5">
          <Button
            size="small"
            aria-label={t("openNamed", { name })}
            onClick={open}
          >
            {t("common:open")}
          </Button>
          <Button
            size="small"
            aria-label={t("runNamed", { name })}
            disabled={run?.status === "running"}
            onClick={() => start({ path, tests: [test], files: [file] })}
          >
            {t("run")}
          </Button>
          <Button
            size="small"
            look="quiet"
            aria-label={t("editNamed", { name })}
            title={t(unsaved ? "editor:saveFirst" : "editTitle")}
            disabled={unsaved}
            onClick={onEdit}
          >
            <Pencil size={14} aria-hidden />
          </Button>
          <TestActions path={path} test={test} unsaved={unsaved} size="small" />
        </span>
      </Cell>
    </tr>
  );
}

function SuiteRun({
  path,
  suite,
  tests,
}: {
  path: string;
  suite: string;
  tests: readonly TestSummary[];
}) {
  const { t } = useTranslation("tests");
  const start = useStartRun();
  const run = useCurrentRun();
  const own = tests.filter((test) => test.suite === suite);
  const name = suite || t("noSuite");
  return (
    <Button
      size="small"
      look="quiet"
      aria-label={t("runSuiteNamed", { name })}
      disabled={run?.status === "running"}
      onClick={() =>
        start({ path, tests: own, files: own.map(({ file }) => file) })
      }
    >
      <Play size={12} fill="currentColor" aria-hidden />
      {t("runSuite")}
    </Button>
  );
}

function Filters({
  tests,
  filters,
  onChange,
}: {
  tests: readonly TestSummary[];
  filters: TestFilters;
  onChange(filters: TestFilters): void;
}) {
  const { t } = useTranslation(["tests", "common"]);
  const { search, ...chosen } = filters;
  const tags = sortedUnique(tests.flatMap((test) => test.tags));
  const suites = sortedUnique(tests.map((test) => test.suite));
  const toggle = <Name extends "browser" | "tag">(
    name: Name,
    value: NonNullable<TestFilters[Name]>,
  ) => {
    const { [name]: current, ...others } = filters;
    onChange(
      current === value
        ? ({ ...others, search } as TestFilters)
        : { ...filters, [name]: value },
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Input
        type="search"
        aria-label={t("searchLabel")}
        placeholder={t("search")}
        value={search}
        onChange={({ target }) =>
          onChange({ ...filters, search: target.value })
        }
        className="max-w-[320px]"
      />
      {suites.length > 1 && (
        <Select
          label={t("filterSuite")}
          value={chosen.suite ?? everything}
          options={[
            { value: everything, label: t("allSuites") },
            ...suites.map((suite) => ({
              value: suite,
              label: suite || t("noSuite"),
            })),
          ]}
          onChange={(value) => {
            const { suite: _suite, ...others } = filters;
            onChange(
              value === everything ? others : { ...others, suite: value },
            );
          }}
          className="max-w-[200px]"
        />
      )}
      <fieldset
        aria-label={t("filterBrowser")}
        className="flex flex-wrap gap-1.5"
      >
        <ChipButton
          pressed={chosen.browser === undefined}
          onClick={() => {
            const { browser: _browser, ...others } = filters;
            onChange(others);
          }}
        >
          {t("anyBrowser")}
        </ChipButton>
        {browserSchema.options.map((browser) => (
          <ChipButton
            key={browser}
            pressed={chosen.browser === browser}
            onClick={() => toggle("browser", browser)}
          >
            {t(`common:browser.${browser}`)}
          </ChipButton>
        ))}
      </fieldset>
      {tags.length > 0 && (
        <fieldset
          aria-label={t("filterTag")}
          className="flex flex-wrap gap-1.5"
        >
          {tags.map((tag) => (
            <ChipButton
              key={tag}
              pressed={chosen.tag === tag}
              onClick={() => toggle("tag", tag)}
            >
              {`#${tag}`}
            </ChipButton>
          ))}
        </fieldset>
      )}
    </div>
  );
}

export function TestsPage({ path }: { path: string }) {
  const { t } = useTranslation(["tests", "layout", "projects"]);
  const { go } = useNavigation();
  const { data, error } = useProjectQuery("tests.list", { path });
  const isUnsaved = useUnsavedTests(path);
  const [filters, setFilters] = useState(noFilters);
  const [editing, edit] = useState<TestSummary>();
  const tests = data?.tests ?? [];
  const shown = filterTests(tests, filters);
  const suites = sortedUnique(shown.map(({ suite }) => suite));
  const grouped = suites.some(Boolean);
  return (
    <>
      <PageHeader title={t("layout:tests")} above={path}>
        <ImportTests path={path} />
        <ExportTestsButton path={path} />
        <EnvironmentSelect path={path} />
        <RunFailedButton path={path} />
        <RunAllButton path={path} />
      </PageHeader>
      {error && <FailureText error={error} />}
      {data && data.problems.length > 0 && (
        <Notice tone="failed" title={t("problems")}>
          <ProblemList problems={data.problems} />
        </Notice>
      )}
      {data && tests.length === 0 && (
        <EmptyCard
          title={t("none")}
          actions={
            <>
              <Button look="primary" onClick={() => go({ name: "recorder" })}>
                {t("projects:recordFirst")}
              </Button>
              <Button onClick={() => go({ name: "settings" })}>
                {t("layout:settings")}
              </Button>
            </>
          }
        >
          {t("noneHelp")}
        </EmptyCard>
      )}
      {tests.length > 0 && (
        <Filters tests={tests} filters={filters} onChange={setFilters} />
      )}
      {tests.length > 0 && shown.length === 0 && (
        <EmptyCard title={t("noMatch")}>
          <Button onClick={() => setFilters(noFilters)}>
            {t("clearFilters")}
          </Button>
        </EmptyCard>
      )}
      {shown.length > 0 && (
        <Table>
          <thead>
            <tr>
              <HeadCell className="w-[31%]">{t("column.name")}</HeadCell>
              <HeadCell className="w-[12%]">{t("column.browser")}</HeadCell>
              <HeadCell className="w-[14%]">{t("column.tag")}</HeadCell>
              <HeadCell className="w-[16%]">{t("column.last")}</HeadCell>
              <HeadCell className="w-[27%] text-right">
                {t("column.actions")}
              </HeadCell>
            </tr>
          </thead>
          {suites.map((suite) => (
            <tbody key={suite}>
              {grouped && (
                <tr>
                  <th
                    colSpan={5}
                    scope="rowgroup"
                    aria-label={suite || t("noSuite")}
                    className="border-hairline border-b bg-faint px-2.5 py-1 text-left font-semibold text-soft text-xs"
                  >
                    <span className="flex items-center justify-between gap-2">
                      {suite || t("noSuite")}
                      <SuiteRun path={path} suite={suite} tests={tests} />
                    </span>
                  </th>
                </tr>
              )}
              {shown
                .filter((test) => test.suite === suite)
                .map((test) => (
                  <TestRow
                    key={`${test.file}:${test.name}`}
                    path={path}
                    test={test}
                    unsaved={isUnsaved(test.file)}
                    onEdit={() => edit(test)}
                  />
                ))}
            </tbody>
          ))}
        </Table>
      )}
      {editing && (
        <EditTestDialog
          path={path}
          test={editing}
          suites={sortedUnique(tests.map(({ suite }) => suite))}
          onClose={() => edit(undefined)}
        />
      )}
    </>
  );
}
