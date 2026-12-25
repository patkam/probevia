import type { Results } from "@probevia/schema";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDate, formatTime } from "./format.js";
import { languages } from "./i18n.js";
import { MockCoverageSection } from "./mock-coverage-section.js";
import { useRowTitle } from "./row-title.js";
import { Segmented } from "./segmented.js";
import { StatusIcon } from "./status-icon.js";
import { TestDetails } from "./test-details.js";

type Filter = "all" | "failed";

export function App({ results }: { results: Results }) {
  const { t, i18n } = useTranslation("report");
  const rowTitle = useRowTitle();
  const { tests, project, environment, startedAt, durationMs } = results;
  const failures = tests.filter(({ status }) => status === "failed").length;
  const flaky = tests.filter((test) => test.flaky).length;
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState(() =>
    Math.max(
      tests.findIndex(({ status }) => status === "failed"),
      0,
    ),
  );
  const test = tests[selected];
  const heading = t("heading");

  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.title = [project, heading].filter(Boolean).join(" · ");
  }, [i18n.language, project, heading]);

  return (
    <main className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-4 font-sans text-[13px] leading-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="min-w-0">
          <h1 className="text-base font-semibold wrap-anywhere">
            {project ?? heading}
          </h1>
          <p className="flex flex-wrap gap-x-2 text-xs text-muted">
            <span>{formatDate(startedAt, i18n.language)}</span>
            {environment !== undefined && (
              <span>{t("environment", { name: environment })}</span>
            )}
            <span>{t("took", { time: formatTime(durationMs) })}</span>
          </p>
        </div>
        <p
          className={`text-sm font-semibold ${failures > 0 ? "text-failed" : "text-passed"}`}
        >
          {failures > 0
            ? t("someFailed", { failed: failures, total: tests.length })
            : t("allPassed", { count: tests.length })}
          {flaky > 0 && (
            <span className="text-muted">
              {" "}
              · {t("flakyCount", { count: flaky })}
            </span>
          )}
        </p>
        <Segmented
          label={t("language")}
          value={i18n.language}
          options={Object.entries(languages).map(([value, label]) => ({
            value,
            label,
            lang: value,
          }))}
          onChange={(language) => i18n.changeLanguage(language)}
        />
      </header>
      {results.mockvia && <MockCoverageSection report={results.mockvia} />}
      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav
          aria-label={t("tests")}
          className="flex flex-col gap-2 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]"
        >
          {failures > 0 && (
            <div>
              <Segmented<Filter>
                label={t("filter")}
                value={filter}
                options={[
                  { value: "all", label: t("all", { count: tests.length }) },
                  {
                    value: "failed",
                    label: t("onlyFailed", { count: failures }),
                  },
                ]}
                onChange={setFilter}
              />
            </div>
          )}
          <ul className="min-h-0 overflow-y-auto rounded border border-line bg-surface p-1">
            {tests.map((item, index) =>
              filter === "failed" && item.status === "passed" ? null : (
                <li
                  key={`${item.file} ${item.name} ${item.browser} ${item.row?.number}`}
                >
                  <button
                    type="button"
                    aria-current={index === selected ? "true" : undefined}
                    onClick={() => setSelected(index)}
                    className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-canvas aria-[current=true]:bg-accent-wash"
                  >
                    <StatusIcon status={item.status} />
                    <span className="min-w-0 flex-1">
                      <span className="block wrap-anywhere">{item.name}</span>
                      {item.row && (
                        <span className="block text-xs text-soft wrap-anywhere">
                          {rowTitle(item.row)}
                        </span>
                      )}
                      <span className="block text-xs text-muted">
                        {item.browser} · {formatTime(item.durationMs)}
                        {item.flaky && " · flaky"}
                      </span>
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </nav>
        {test && (
          <TestDetails key={selected} test={test} capture={results.capture} />
        )}
      </div>
    </main>
  );
}
