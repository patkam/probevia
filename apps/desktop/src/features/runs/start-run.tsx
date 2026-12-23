import type { TestSummary } from "@probevia/protocol";
import type { Browser } from "@probevia/schema";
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
import { chosenEnvironment } from "./environment.js";

interface RunRequest {
  path: string;
  tests: readonly TestSummary[];
  files?: string[];
}

type Question =
  | { ask: "commands"; request: RunRequest; dangerous: TestSummary[] }
  | {
      ask: "browser";
      again: () => Promise<void>;
      browser: Browser;
      progress: "idle" | "downloading" | "failed";
    };

type StartRun = (request: RunRequest) => void;
type WithBrowser = (
  browser: Browser,
  action: () => Promise<void>,
) => Promise<void>;

const StartRunContext = createContext<StartRun | undefined>(undefined);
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
  const [question, setQuestion] = useState<Question>();
  const close = () => setQuestion(undefined);

  const isMissing = async (browser: Browser, again: () => Promise<void>) => {
    const { installed } = await call("browser.status", { browser });
    if (!installed) {
      setQuestion({ ask: "browser", again, browser, progress: "idle" });
    }
    return !installed;
  };

  const withBrowser: WithBrowser = async (browser, action) => {
    if (await isMissing(browser, () => withBrowser(browser, action))) return;
    close();
    await action();
  };

  const start = async (request: RunRequest) => {
    const { path, tests, files } = request;
    const browsers = new Set(tests.flatMap((test) => test.browsers));
    for (const browser of browsers) {
      if (await isMissing(browser, () => start(request))) return;
    }
    close();
    const project = await queries.ensureQueryData(
      queryOf("project.summary", { path }),
    );
    const environment = chosenEnvironment(saved, project);
    await call("run.start", {
      path,
      language,
      ...(files ? { files } : {}),
      ...(environment === undefined ? {} : { environment }),
    });
    go({ name: "run" });
  };

  const ask: StartRun = (request) => {
    const dangerous = request.tests.filter((test) => test.runsCommands);
    if (dangerous.length > 0) {
      setQuestion({ ask: "commands", request, dangerous });
    } else void attempt(() => start(request));
  };

  const download = async (browser: Browser) => {
    setQuestion((now) =>
      now?.ask === "browser" ? { ...now, progress: "downloading" } : now,
    );
    if (!(await attempt(() => call("browser.install", { browser })))) close();
  };

  useEffect(() =>
    onEvent((event) => {
      if (event.type !== "browserInstalled") return;
      if (question?.ask !== "browser" || question.browser !== event.browser) {
        return;
      }
      if (event.ok) void attempt(question.again);
      else setQuestion({ ...question, progress: "failed" });
    }),
  );

  return (
    <StartRunContext value={ask}>
      <WithBrowserContext value={withBrowser}>{children}</WithBrowserContext>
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
                  void attempt(() => start(question.request));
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
          browser={question.browser}
          progress={question.progress}
          onDownload={() => void download(question.browser)}
          onClose={close}
        />
      )}
    </StartRunContext>
  );
}

function BrowserDialog({
  browser,
  progress,
  onDownload,
  onClose,
}: {
  browser: Browser;
  progress: "idle" | "downloading" | "failed";
  onDownload(): void;
  onClose(): void;
}) {
  const { t } = useTranslation(["runs", "common"]);
  const name = t(`common:browser.${browser}`);
  return (
    <Dialog
      title={t("missingBrowser", { browser: name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            disabled={progress === "downloading"}
            onClick={onDownload}
          >
            {t("download")}
          </Button>
        </>
      }
    >
      <p>{t("missingBrowserHelp", { browser: name })}</p>
      {progress === "downloading" && (
        <p role="status">{t("downloading", { browser: name })}</p>
      )}
      {progress === "failed" && (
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

export function useWithBrowser(): WithBrowser {
  const withBrowser = useContext(WithBrowserContext);
  if (!withBrowser) throw new Error("no run provider");
  return withBrowser;
}
