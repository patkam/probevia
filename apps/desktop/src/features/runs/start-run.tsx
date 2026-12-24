import type { ProjectSummary, TestSummary } from "@probevia/protocol";
import {
  type Browser,
  type DownloadableBrowser,
  downloadableBrowserSchema,
} from "@probevia/schema";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useBrowsers, useDownloadBrowser } from "../../app/browsers.js";
import {
  useCall,
  useEngine,
  useProjectQueryOptions,
} from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { DownloadProgress } from "../settings/browsers-card.js";
import { chosenEnvironment } from "./environment.js";

interface RunRequest {
  path: string;
  tests: readonly TestSummary[];
  files?: string[];
  environment?: string;
}

interface CheckedRequest extends Pick<RunRequest, "path" | "tests"> {
  firstBrowserOnly?: boolean;
}

type Question =
  | { ask: "commands"; go: () => Promise<void>; dangerous: TestSummary[] }
  | {
      ask: "browser";
      again: () => Promise<void>;
      browser: Browser;
      download: DownloadableBrowser | undefined;
      failed: boolean;
    };

type StartRun = (request: RunRequest) => void;
type WhenReady = (
  request: CheckedRequest,
  action: (environment: string | undefined) => Promise<void>,
) => void;
type WithBrowser = (path: string, action: () => Promise<void>) => Promise<void>;

const StartRunContext = createContext<StartRun | undefined>(undefined);
const WhenReadyContext = createContext<WhenReady | undefined>(undefined);
const WithBrowserContext = createContext<WithBrowser | undefined>(undefined);

export function StartRunProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["runs", "tests", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const language = useLanguage();
  const { onEvent } = useEngine();
  const { go } = useNavigation();
  const { saved } = useAppState();
  const queries = useQueryClient();
  const queryOf = useProjectQueryOptions();
  const startDownload = useDownloadBrowser();
  const [question, setQuestion] = useState<Question>();
  const close = () => setQuestion(undefined);

  const isMissing = async (
    browser: Browser,
    project: ProjectSummary,
    again: () => Promise<void>,
  ) => {
    const { installed } = await call("browser.status", { browser });
    if (installed) return false;
    const { data } = downloadableBrowserSchema.safeParse(browser);
    const isDefault = project.usesDefaultBrowser && project.browser === browser;
    const download = data ?? (isDefault ? "chromium" : undefined);
    setQuestion({ ask: "browser", again, browser, download, failed: false });
    return true;
  };

  const withBrowser: WithBrowser = async (path, action) => {
    const project = await queries.fetchQuery(
      queryOf("project.summary", { path }),
    );
    const again = () => withBrowser(path, action);
    if (project.browser && (await isMissing(project.browser, project, again))) {
      return;
    }
    close();
    await action();
  };

  const checkBrowsers = async (
    request: CheckedRequest,
    action: (environment: string | undefined) => Promise<void>,
  ) => {
    const { path, tests, firstBrowserOnly } = request;
    const [project, list] = await Promise.all([
      queries.fetchQuery(queryOf("project.summary", { path })),
      queries.fetchQuery(queryOf("tests.list", { path })),
    ]);
    const wanted = new Set(tests.map(({ file }) => file));
    const browsers = list.tests
      .filter(({ file }) => wanted.has(file))
      .flatMap(({ browsers: all }) =>
        firstBrowserOnly ? all.slice(0, 1) : all,
      );
    for (const browser of new Set(browsers)) {
      const again = () => checkBrowsers(request, action);
      if (await isMissing(browser, project, again)) return;
    }
    close();
    await action(chosenEnvironment(saved, project));
  };

  const whenReady: WhenReady = (request, action) => {
    const dangerous = request.tests.filter((test) => test.runsCommands);
    const next = () => checkBrowsers(request, action);
    if (dangerous.length > 0) {
      setQuestion({ ask: "commands", go: next, dangerous });
    } else void attempt(next);
  };

  const start: StartRun = (request) =>
    whenReady(request, async (chosen) => {
      const { path, files, environment = chosen } = request;
      await call("run.start", {
        path,
        language,
        ...(files ? { files } : {}),
        ...(environment === undefined ? {} : { environment }),
      });
      go({ name: "run" });
    });

  const download = async (browser: DownloadableBrowser) => {
    setQuestion((now) =>
      now?.ask === "browser" ? { ...now, failed: false } : now,
    );
    if (!(await attempt(() => startDownload(browser)))) close();
  };

  useEffect(() =>
    onEvent((event) => {
      if (event.type !== "browserInstalled") return;
      if (question?.ask !== "browser" || question.download !== event.browser) {
        return;
      }
      if (event.ok) void attempt(question.again);
      else if (event.cancelled) close();
      else setQuestion({ ...question, failed: true });
    }),
  );

  return (
    <StartRunContext value={start}>
      <WhenReadyContext value={whenReady}>
        <WithBrowserContext value={withBrowser}>{children}</WithBrowserContext>
      </WhenReadyContext>
      {question?.ask === "commands" && (
        <Dialog
          title={t("tests:confirmTitle")}
          onClose={close}
          footer={
            <>
              <Button onClick={close}>{t("common:cancel")}</Button>
              <Button
                look="primary"
                onClick={() => {
                  close();
                  void attempt(question.go);
                }}
              >
                {t("tests:confirmRun")}
              </Button>
            </>
          }
        >
          <p>{t("tests:runsCommandsHelp")}</p>
          <ul
            aria-label={t("tests:confirmList")}
            className="flex list-disc flex-col gap-1 pl-5"
          >
            {question.dangerous.map(({ file, name }) => (
              <li key={file} className="[overflow-wrap:anywhere]">
                {name}{" "}
                <span className="font-mono text-muted text-xs">{file}</span>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {question?.ask === "browser" && (
        <BrowserDialog
          {...question}
          onDownload={(browser) => void download(browser)}
          onSettings={() => {
            close();
            go({ name: "settings" });
          }}
          onClose={close}
        />
      )}
    </StartRunContext>
  );
}

function BrowserDialog({
  browser,
  download,
  failed,
  onDownload,
  onSettings,
  onClose,
}: {
  browser: Browser;
  download: DownloadableBrowser | undefined;
  failed: boolean;
  onDownload(browser: DownloadableBrowser): void;
  onSettings(): void;
  onClose(): void;
}) {
  const { t } = useTranslation(["runs", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const states = useBrowsers();
  const name = t(`common:browser.${browser}`);
  const progress = states.find(
    (state) => state.browser === download,
  )?.downloading;
  const cancel = () => {
    if (download && progress) {
      void attempt(() => call("browser.cancel", { browser: download }));
    }
    onClose();
  };
  const help =
    download === undefined
      ? "chosenBrowserHelp"
      : download === browser
        ? "missingBrowserHelp"
        : "noBrowserHelp";
  return (
    <Dialog
      title={t("missingBrowser", { browser: name })}
      onClose={cancel}
      footer={
        <>
          <Button onClick={cancel}>{t("common:cancel")}</Button>
          {download === undefined ? (
            <Button look="primary" onClick={onSettings}>
              {t("openSettings")}
            </Button>
          ) : (
            <Button
              look="primary"
              disabled={progress !== undefined}
              onClick={() => onDownload(download)}
            >
              {t("download", { browser: t(`common:browser.${download}`) })}
            </Button>
          )}
        </>
      }
    >
      <p>{t(help, { browser: name })}</p>
      {download && progress && (
        <DownloadProgress
          name={t(`common:browser.${download}`)}
          progress={progress}
        />
      )}
      {failed && !progress && (
        <Notice tone="failed" title={t("downloadFailed")} />
      )}
    </Dialog>
  );
}

export function useStartRun(): StartRun {
  const start = useContext(StartRunContext);
  if (!start) throw new Error("no run provider");
  return start;
}

export function useWhenReady(): WhenReady {
  const whenReady = useContext(WhenReadyContext);
  if (!whenReady) throw new Error("no run provider");
  return whenReady;
}

export function useWithBrowser(): WithBrowser {
  const withBrowser = useContext(WithBrowserContext);
  if (!withBrowser) throw new Error("no run provider");
  return withBrowser;
}
