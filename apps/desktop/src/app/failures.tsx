import { missingEnvironmentValue, textOf } from "@probevia/messages";
import { EngineError, type Problem } from "@probevia/protocol";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/button.js";
import { Dialog } from "../components/ui/dialog.js";
import { useLanguage } from "./language.js";
import { useNavigation } from "./navigation.js";

export function ProblemList({ problems }: { problems: readonly Problem[] }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <ul className="flex min-w-0 select-text flex-col gap-1.5">
      {problems.map(({ message, file, line }) => (
        <li
          key={`${file}:${line}:${message.text}`}
          className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          {textOf(message, language)}
          {file && (
            <span className="block font-mono text-muted text-xs">
              {file}
              {line !== undefined && ` · ${t("line", { line })}`}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export class ExplainedFailure extends Error {}

export function FailureText({ error }: { error: unknown }) {
  const { t } = useTranslation(["errors", "runs", "editor"]);
  if (error instanceof ExplainedFailure) return error.message;
  if (error instanceof EngineError) {
    if (error.reason === "disconnected") return t("disconnected");
    if (error.reason === "busy") return t("runs:busy");
    if (error.reason === "fileChanged") return t("editor:changedOutside");
    if (error.reason === "noTests") return t("runs:noTests");
    if (error.problems.length > 0) {
      return <ProblemList problems={error.problems} />;
    }
  }
  const detail = error instanceof Error ? error.message : String(error);
  return t("internal", { detail });
}

type Attempt = (action: () => Promise<unknown>) => Promise<boolean>;

const AttemptContext = createContext<Attempt | undefined>(undefined);

export function FailureProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["errors", "common", "pools", "settings"]);
  const [failure, setFailure] = useState<{ error: unknown }>();
  const attempt = useCallback<Attempt>(async (action) => {
    try {
      await action();
      return true;
    } catch (error) {
      setFailure({ error });
      return false;
    }
  }, []);
  const { go } = useNavigation();
  const close = () => setFailure(undefined);
  const poolShort =
    failure?.error instanceof EngineError &&
    failure.error.reason === "poolShort";
  const secret =
    failure?.error instanceof EngineError
      ? failure.error.problems
          .map(({ message }) => missingEnvironmentValue(message))
          .find((name) => name !== undefined)
      : undefined;
  return (
    <AttemptContext value={attempt}>
      {children}
      {failure && (
        <Dialog
          title={t(poolShort ? "pools:short" : "title")}
          onClose={close}
          footer={
            <>
              {poolShort && (
                <Button
                  onClick={() => {
                    close();
                    go({ name: "pools", importing: true });
                  }}
                >
                  {t("pools:addData")}
                </Button>
              )}
              {secret !== undefined && (
                <Button
                  onClick={() => {
                    close();
                    go({ name: "settings", secret });
                  }}
                >
                  {t("settings:setSecret", { name: secret })}
                </Button>
              )}
              <Button look="primary" onClick={close}>
                {t("common:close")}
              </Button>
            </>
          }
        >
          <FailureText error={failure.error} />
        </Dialog>
      )}
    </AttemptContext>
  );
}

export function useAttempt(): Attempt {
  const attempt = useContext(AttemptContext);
  if (!attempt) throw new Error("no failure provider");
  return attempt;
}
