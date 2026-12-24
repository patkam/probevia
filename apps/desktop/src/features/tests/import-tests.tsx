import {
  EngineError,
  type ImportItem,
  type ParamsOf,
  type TestImport,
} from "@probevia/protocol";
import { useQuery } from "@tanstack/react-query";
import { FileInput } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useCall,
  useProjectQueryOptions,
  useRefreshProject,
} from "../../app/engine.js";
import { FailureText, ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Select } from "../../components/ui/select.js";
import {
  hasNeeds,
  NeedsList,
  PackedList,
  PackedRow,
  PathList,
} from "./package-parts.js";

type Choices = ParamsOf<"tests.import">["choices"];
type Choice = Choices[string];

const choiceNames = ["keep", "skip", "replace"] as const;

function ChoiceSelect({
  label,
  isTest,
  value,
  onChange,
}: {
  label: string;
  isTest: boolean;
  value: Choice;
  onChange(choice: Choice): void;
}) {
  const { t } = useTranslation("tests");
  return (
    <Select
      label={label}
      value={value}
      options={choiceNames.map((choice) => ({
        value: choice,
        label: t(`choice.${choice === "skip" && !isTest ? "use" : choice}`),
      }))}
      onChange={onChange}
      className="w-[120px]"
    />
  );
}

function ImportRow({
  item,
  choice,
  onChoose,
}: {
  item: ImportItem;
  choice: Choice;
  onChoose(choice: Choice): void;
}) {
  const { t } = useTranslation("tests");
  const { path, kind, name, state, takenBy } = item;
  if (kind === "picture") return null;
  return (
    <PackedRow path={path} kind={kind} name={name}>
      {state === "new" && `${t(`kind.${kind}`)} · ${t("importNew")}`}
      {state === "same" && t("importSame")}
      {state === "taken" && (
        <>
          <span className="max-w-[220px] text-right [overflow-wrap:anywhere]">
            {t("importTaken", { file: takenBy })}
          </span>
          <ChoiceSelect
            label={t("importChoice", { file: path })}
            isTest={kind === "test"}
            value={choice}
            onChange={onChoose}
          />
        </>
      )}
    </PackedRow>
  );
}

function ImportContents({
  plan,
  choices,
  onChoose,
}: {
  plan: TestImport;
  choices: Choices;
  onChoose(choices: Choices): void;
}) {
  const { t } = useTranslation("tests");
  const { items, problems, missing, ignored, needs } = plan;
  const taken = items.filter(({ state }) => state === "taken");
  const rows = [...taken, ...items.filter(({ state }) => state !== "taken")];
  const [all, setAll] = useState<Choice>("keep");
  const pictures = items.filter(({ kind }) => kind === "picture").length;
  const commands = items.flatMap((item) => item.commands);
  const isDone =
    items.length > 0 && items.every(({ state }) => state === "same");
  return (
    <>
      {problems.length > 0 && (
        <Notice tone="failed" title={t("importProblems")}>
          <ProblemList problems={problems} />
        </Notice>
      )}
      {isDone && <Notice tone="passed" title={t("importNothing")} />}
      {commands.length > 0 && !isDone && (
        <Notice tone="warning" title={t("importCommands")}>
          <PathList paths={[...new Set(commands)]} />
          <p>{t("runsCommandsHelp")}</p>
        </Notice>
      )}
      {taken.length > 1 && (
        <div className="flex items-center justify-between gap-3">
          <span>{t("importChoiceAll")}</span>
          <ChoiceSelect
            label={t("importChoiceAll")}
            isTest
            value={all}
            onChange={(choice) => {
              setAll(choice);
              onChoose(
                Object.fromEntries(taken.map(({ path }) => [path, choice])),
              );
            }}
          />
        </div>
      )}
      {items.length > 0 && (
        <PackedList pictures={pictures}>
          {rows.map((item) => (
            <ImportRow
              key={item.path}
              item={item}
              choice={choices[item.path] ?? "keep"}
              onChoose={(choice) =>
                onChoose({ ...choices, [item.path]: choice })
              }
            />
          ))}
        </PackedList>
      )}
      {taken.length > 0 && (
        <p className="text-muted text-xs">
          {t(
            taken.some(({ path }) => choices[path] === "replace")
              ? "importReplaceHelp"
              : "importKeepHelp",
          )}
        </p>
      )}
      {missing.length > 0 && (
        <Notice tone="warning" title={t("importMissing")}>
          <PathList paths={missing} />
          <p>{t("importMissingHelp")}</p>
        </Notice>
      )}
      {ignored.length > 0 && (
        <Notice tone="warning" title={t("importIgnored")}>
          <PathList paths={ignored} />
          <p>{t("importIgnoredHelp")}</p>
        </Notice>
      )}
      {hasNeeds(needs) && (
        <section className="flex flex-col gap-1">
          <h3 className="font-semibold">{t("importNeeds")}</h3>
          <NeedsList needs={needs} />
        </section>
      )}
    </>
  );
}

function ImportTestsDialog({
  path,
  from,
  onClose,
}: {
  path: string;
  from: string[];
  onClose(): void;
}) {
  const { t } = useTranslation(["tests", "common", "layout"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { go } = useNavigation();
  const queryOptions = useProjectQueryOptions();
  const [choices, setChoices] = useState<Choices>({});
  const [busy, setBusy] = useState(false);
  const [hasChanged, setHasChanged] = useState(false);
  const [done, setDone] = useState<{ tests: number; plan: TestImport }>();
  const { data, error, refetch } = useQuery({
    ...queryOptions("tests.importPlan", { path, from }),
    enabled: !busy && !done,
    gcTime: 0,
  });
  const plan = done?.plan ?? data;
  const canImport = plan?.items.some(({ state }) => state !== "same") ?? false;
  const bring = async () => {
    if (!plan) return;
    setBusy(true);
    setHasChanged(false);
    await attempt(async () => {
      try {
        const { files } = await call("tests.import", {
          path,
          from,
          version: plan.version,
          choices,
        });
        setDone({ tests: files.length, plan });
        await refresh(path);
      } catch (failure) {
        const isChange =
          failure instanceof EngineError && failure.reason === "fileChanged";
        if (!isChange) throw failure;
        await refetch();
        setHasChanged(true);
      }
    });
    setBusy(false);
  };
  if (done) {
    const { needs } = done.plan;
    return (
      <Dialog
        title={t("importTitle")}
        onClose={onClose}
        footer={
          <>
            {hasNeeds(needs) && (
              <Button
                onClick={() => {
                  onClose();
                  go({ name: "settings" });
                }}
              >
                {t("layout:settings")}
              </Button>
            )}
            <Button look="primary" onClick={onClose}>
              {t("common:close")}
            </Button>
          </>
        }
      >
        <Notice
          tone="passed"
          title={
            done.tests > 0
              ? t("importDone", { count: done.tests })
              : t("importDoneOther")
          }
        />
        {hasNeeds(needs) && (
          <section className="flex flex-col gap-1">
            <h3 className="font-semibold">{t("importNeeds")}</h3>
            <NeedsList needs={needs} />
          </section>
        )}
      </Dialog>
    );
  }
  return (
    <Dialog
      title={t("importTitle")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            disabled={busy || !canImport}
            onClick={() => void bring()}
          >
            {t("import")}
          </Button>
        </>
      }
    >
      {hasChanged && <Notice tone="warning" title={t("importChanged")} />}
      {error && (
        <div role="alert" className="text-failed">
          <FailureText error={error} />
        </div>
      )}
      {!plan && !error && <p className="text-muted">{t("importReading")}</p>}
      {plan && !error && (
        <ImportContents plan={plan} choices={choices} onChoose={setChoices} />
      )}
    </Dialog>
  );
}

export function ImportTests({ path }: { path: string }) {
  const { t } = useTranslation("tests");
  const platform = usePlatform();
  const attempt = useAttempt();
  const [from, setFrom] = useState<string[]>();
  const [isOver, setIsOver] = useState(false);
  const isOpen = from !== undefined;
  useEffect(() => {
    if (isOpen) return;
    const stop = platform.onFileDrop((drop) => {
      setIsOver(drop.type === "over");
      if (drop.type === "drop" && drop.files.length > 0) setFrom(drop.files);
    });
    return () => {
      stop();
      setIsOver(false);
    };
  }, [isOpen, platform]);
  const choose = () =>
    attempt(async () => {
      const files = await platform.pickTestFiles(t("importPick"));
      if (files.length > 0) setFrom(files);
    });
  return (
    <>
      <Button onClick={() => void choose()}>
        <FileInput size={14} aria-hidden />
        {t("import")}
      </Button>
      {isOver && (
        <div
          role="status"
          className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded border-2 border-primary border-dashed bg-surface/90 font-semibold text-[15px]"
        >
          {t("importDrop")}
        </div>
      )}
      {from && (
        <ImportTestsDialog
          path={path}
          from={from}
          onClose={() => setFrom(undefined)}
        />
      )}
    </>
  );
}
