import type { ProjectSummary } from "@probevia/protocol";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useFormat } from "../../app/format.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { RunResult } from "../runs/run-table.js";
import { BrowserSelect } from "../settings/browser-select.js";
import { useChecks } from "./checks.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";
import { useProjectSummaries } from "./project-menu.js";
import { UnreadableProject } from "./project-state.js";

function Row({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] items-center gap-3">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-soft">
          {label}
        </label>
      ) : (
        <span className="text-soft">{label}</span>
      )}
      <div className="flex min-w-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

function ProjectDetails({ summary }: { summary: ProjectSummary }) {
  const { t } = useTranslation(["projects", "common"]);
  const { current, openProject, removeProject, renameProject } = useAppState();
  const { go } = useNavigation();
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const format = useFormat();
  const checks = useChecks();
  const id = useId();
  const { path, name = "", url = "", browser, lastRun } = summary;
  const { usesDefaultBrowser } = summary;
  const save = (change: () => Promise<unknown>) =>
    attempt(async () => {
      await change();
      await refresh(path);
    });
  return (
    <Card className="min-w-0 flex-1">
      <div className="flex flex-col gap-2.5 p-3.5">
        <Row label={t("name")} htmlFor={`${id}-name`}>
          <SavedInput
            id={`${id}-name`}
            value={name}
            check={checks.required}
            onSave={async (value) => {
              const saved = await save(() =>
                call("project.update", {
                  path,
                  changes: [{ path: ["name"], value }],
                }),
              );
              if (saved) renameProject(path, value);
            }}
          />
        </Row>
        <Row label={t("browser")}>
          <BrowserSelect
            label={t("browser")}
            value={usesDefaultBrowser ? undefined : browser}
            defaultBrowser={usesDefaultBrowser ? browser : undefined}
            onChange={(value) =>
              void save(() =>
                call("project.update", {
                  path,
                  changes: [
                    {
                      path: ["settings", "browser"],
                      ...(value === undefined ? {} : { value }),
                    },
                  ],
                }),
              )
            }
          />
        </Row>
        <Row label={t("url")} htmlFor={`${id}-url`}>
          <SavedInput
            id={`${id}-url`}
            className="font-mono"
            value={url}
            check={checks.url}
            onSave={(value) =>
              save(() => call("project.changeUrl", { path, url: value }))
            }
          />
        </Row>
        <Row label={t("folder")}>
          <span
            title={path}
            className="min-w-0 flex-1 select-text truncate font-mono text-soft"
          >
            {path}
          </span>
          <Button
            size="small"
            onClick={() => void attempt(() => platform.showInFolder(path))}
          >
            {t("showFolder")}
          </Button>
        </Row>
        <Row label={t("tests")}>
          {t("common:count", { count: summary.testCount })}
        </Row>
        <Row label={t("lastRun")}>
          {lastRun ? (
            <>
              {format.date(lastRun.startedAt)}
              <RunResult run={lastRun} />
            </>
          ) : (
            t("common:neverRun")
          )}
        </Row>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-line border-t px-3.5 py-2.5">
        <Button
          look="primary"
          onClick={() => {
            openProject(path);
            go({ name: "tests" });
          }}
        >
          {t("openThis")}
        </Button>
        <span className="flex-1 text-muted text-xs">
          {path === current?.path && `${t("isOpen")} · `}
          {t("savedAtOnce")}
        </span>
        <Button look="danger" onClick={() => removeProject(path)}>
          {t("removeFromList")}
        </Button>
      </div>
      <p className="px-3.5 pb-2.5 text-muted text-xs">{t("removeHelp")}</p>
    </Card>
  );
}

export function ManageProjectsPage() {
  const { t } = useTranslation(["projects", "common"]);
  const { current } = useAppState();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const projects = useProjectSummaries();
  const [chosen, choose] = useState(current?.path);
  const shown =
    projects.find(({ path }) => path === chosen) ??
    projects.find(({ path }) => path === current?.path);
  const describe = (summary: ProjectSummary) =>
    summary.state === "ready" && summary.browser
      ? t("summary", {
          browser: t(`common:browser.${summary.browser}`),
          tests: t("common:count", { count: summary.testCount }),
        })
      : summary.state !== "ready" && t(`state.${summary.state}`);
  return (
    <>
      <PageHeader title={t("manage")}>
        <Button onClick={openExisting}>{t("openExisting")}</Button>
        <Button onClick={() => create()}>{t("create")}</Button>
      </PageHeader>
      <div className="flex items-start gap-3.5">
        <Card className="w-[260px] shrink-0 overflow-hidden">
          <ul aria-label={t("list")}>
            {projects.map(({ path, name, summary }) => (
              <li key={path}>
                <button
                  type="button"
                  aria-pressed={path === shown?.path}
                  title={path}
                  onClick={() => choose(path)}
                  className="flex w-full flex-col border-hairline border-b px-3 py-2 text-left hover:bg-[#f0f1f3] aria-pressed:bg-accent-soft"
                >
                  <span className="max-w-full truncate font-medium">
                    {name}
                  </span>
                  <span className="text-muted text-xs">
                    {summary && describe(summary)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {shown?.summary?.state === "ready" && (
          <ProjectDetails key={shown.path} summary={shown.summary} />
        )}
        {shown?.summary && shown.summary.state !== "ready" && (
          <div className="min-w-0 flex-1">
            <UnreadableProject summary={shown.summary} />
          </div>
        )}
      </div>
    </>
  );
}
