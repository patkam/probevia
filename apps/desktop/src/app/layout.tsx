import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/button.js";
import { EmptyCard } from "../components/ui/card.js";
import { DashboardPage } from "../features/dashboard/dashboard-page.js";
import { PoolsPage } from "../features/pools/pools-page.js";
import { CreateProjectProvider } from "../features/projects/create-project-dialog.js";
import { ManageProjectsPage } from "../features/projects/manage-projects-page.js";
import { OpenProjectProvider } from "../features/projects/open-project.js";
import { ProjectStatePage } from "../features/projects/project-state.js";
import { WelcomePage } from "../features/projects/welcome-page.js";
import { RecorderPage } from "../features/recorder/recorder-page.js";
import { ResultPage } from "../features/results/result-page.js";
import { ReusableStepsPage } from "../features/reusable-steps/reusable-steps-page.js";
import { RunPage } from "../features/runs/run-page.js";
import { RunsPage } from "../features/runs/runs-page.js";
import { StartRunProvider } from "../features/runs/start-run.js";
import { SettingsPage } from "../features/settings/settings-page.js";
import { FlowNamesProvider } from "../features/tests/flow-names.js";
import { TestPage } from "../features/tests/test-page.js";
import { TestsPage } from "../features/tests/tests-page.js";
import { useAppState } from "./app-state.js";
import { useEngine } from "./engine.js";
import { FailureProvider } from "./failures.js";
import { type Screen, useNavigation } from "./navigation.js";
import { Sidebar } from "./sidebar.js";
import { StatusBar } from "./status-bar.js";

function ProjectScreen({ screen, path }: { screen: Screen; path: string }) {
  switch (screen.name) {
    case "dashboard":
      return <DashboardPage path={path} />;
    case "tests":
      return <TestsPage path={path} />;
    case "test":
      return (
        <TestPage
          key={screen.file}
          path={path}
          file={screen.file}
          line={screen.line}
          dataRow={screen.dataRow}
          inspect={screen.inspect}
        />
      );
    case "reusableSteps":
      return (
        <ReusableStepsPage
          path={path}
          file={screen.file}
          line={screen.line}
          editing={screen.editing}
        />
      );
    case "pools":
      return <PoolsPage path={path} {...screen} />;
    case "recorder":
      return <RecorderPage path={path} isFlow={screen.as === "flow"} />;
    case "runs":
      return <RunsPage path={path} />;
    case "run":
      return <RunPage />;
    case "result":
      return (
        <ResultPage
          key={screen.runId}
          path={path}
          runId={screen.runId}
          shown={screen.test}
        />
      );
    case "settings":
      return <SettingsPage path={path} secret={screen.secret} />;
    case "projects":
      return <ManageProjectsPage />;
  }
}

function EngineFailed() {
  const { t } = useTranslation(["layout", "common"]);
  const { retry } = useEngine();
  return (
    <EmptyCard
      title={t("engineFailed")}
      actions={
        <Button look="primary" onClick={retry}>
          {t("common:tryAgain")}
        </Button>
      }
    >
      {t("engineFailedHelp")}
    </EmptyCard>
  );
}

function CurrentScreen() {
  const { status } = useEngine();
  const { screen } = useNavigation();
  const { current } = useAppState();
  if (status.phase === "failed") return <EngineFailed />;
  if (screen.name === "settings" && !current) return <SettingsPage />;
  if (!current) return <WelcomePage />;
  if (screen.name === "projects") return <ManageProjectsPage />;
  return (
    <ProjectStatePage
      key={current.path}
      path={current.path}
      settings={screen.name === "settings"}
    >
      <FlowNamesProvider path={current.path}>
        <ProjectScreen screen={screen} path={current.path} />
      </FlowNamesProvider>
    </ProjectStatePage>
  );
}

function BrokenPage({ error }: { error: Error }) {
  const { t } = useTranslation("errors");
  return (
    <EmptyCard title={t("page")}>
      {t("internal", { detail: error.message })}
    </EmptyCard>
  );
}

class PageBoundary extends Component<
  { children: ReactNode },
  { error?: Error }
> {
  override state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state;
    return error ? <BrokenPage error={error} /> : this.props.children;
  }
}

export function Layout() {
  const { screen } = useNavigation();
  return (
    <FailureProvider>
      <StartRunProvider>
        <CreateProjectProvider>
          <OpenProjectProvider>
            <div className="flex h-full flex-col">
              <div className="flex min-h-0 flex-1">
                <Sidebar />
                <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-4.5 pt-3.5 pb-5">
                  <PageBoundary key={screen.name}>
                    <CurrentScreen />
                  </PageBoundary>
                </main>
              </div>
              <StatusBar />
            </div>
          </OpenProjectProvider>
        </CreateProjectProvider>
      </StartRunProvider>
    </FailureProvider>
  );
}
