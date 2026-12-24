import type { Recording } from "@probevia/protocol";
import type { Step } from "@probevia/schema";
import { Camera, Circle, ListChecks, Pause, Play, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useDraft } from "../../app/drafts.js";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { screenOf, useNavigation } from "../../app/navigation.js";
import { type CurrentRecording, useRecording } from "../../app/recording.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { InspectorPanel, PointingPanel } from "../inspector/inspector-panel.js";
import { chosenEnvironment, EnvironmentSelect } from "../runs/environment.js";
import { useOpenBrowser } from "./open-browser.js";
import { RecordedSteps } from "./recorded-steps.js";
import { RecordingNotices } from "./recording-notices.js";

function readUrl(text: string): string | undefined {
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  return /^https?:/i.test(url) && URL.canParse(url) ? url : undefined;
}

function StartForm({ path, isFlow }: { path: string; isFlow: boolean }) {
  const { t } = useTranslation("recorder");
  const language = useLanguage();
  const { saved } = useAppState();
  const openBrowser = useOpenBrowser(path);
  const { data: project } = useProjectQuery("project.summary", { path });
  const { data: settings } = useProjectQuery("project.settings", { path });
  const [url, setUrl] = useState<string>();
  const [name, setName] = useState("");
  const [starting, setStarting] = useState(false);
  const environment = chosenEnvironment(saved, project);
  const target = settings?.targets[0];
  const projectUrl =
    settings?.environments.find((item) => item.name === environment)?.targets[
      target?.name ?? ""
    ] ??
    target?.baseUrl ??
    "";
  const shownUrl = url ?? projectUrl;
  const isProjectUrl = shownUrl.trim() === projectUrl;
  const wantedUrl = readUrl(shownUrl.trim());
  const isBad = url !== undefined && !isProjectUrl && !wantedUrl;
  const defaultName = () =>
    t(isFlow ? "defaultFlowName" : "defaultName", {
      time: new Date().toLocaleString(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    });

  const begin = async () => {
    setStarting(true);
    await openBrowser(
      name.trim() || defaultName(),
      isProjectUrl && target ? { target: target.name } : { url: wantedUrl },
      { for: isFlow ? "newFlow" : "newTest" },
    );
    setStarting(false);
  };

  return (
    <Card className="p-4">
      <form
        className="flex flex-wrap items-end gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          void begin();
        }}
      >
        <label
          htmlFor="record-url"
          className="flex flex-[1_1_260px] flex-col gap-1.5 text-soft"
        >
          {t("url")}
          <Input
            id="record-url"
            value={shownUrl}
            aria-invalid={isBad}
            onChange={(event) => setUrl(event.target.value)}
            className="font-mono"
          />
        </label>
        <label
          htmlFor="record-name"
          className="flex flex-[1_1_180px] flex-col gap-1.5 text-soft"
        >
          {t(isFlow ? "flowName" : "name")}
          <Input
            id="record-name"
            value={name}
            placeholder={defaultName()}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Button
          type="submit"
          look="primary"
          disabled={
            !settings || starting || (!wantedUrl && !(isProjectUrl && target))
          }
        >
          <Circle size={12} fill="currentColor" aria-hidden />
          {starting ? t("starting") : t("start")}
        </Button>
      </form>
      {isBad && <FieldProblem>{t("badUrl")}</FieldProblem>}
    </Card>
  );
}

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}

function RecordedTime({
  recording,
  receivedAt,
}: {
  recording: Recording;
  receivedAt: number;
}) {
  const { t } = useTranslation("recorder");
  const [now, setNow] = useState(Date.now);
  const running = recording.status === "recording";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running]);
  const extra = running ? Math.max(0, now - receivedAt) : 0;
  return (
    <span role="timer" aria-label={t("time")} className="font-mono text-muted">
      {clock(recording.recordedMs + extra)}
    </span>
  );
}

function RecordingBar({
  recording,
  receivedAt,
  onKeep,
  onDiscard,
}: {
  recording: Recording;
  receivedAt: number;
  onKeep?: ((steps: readonly Step[]) => void) | undefined;
  onDiscard(): void;
}) {
  const { t } = useTranslation("recorder");
  const { current, forget } = useRecording();
  const { name, purpose } = current;
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { go } = useNavigation();
  const [saving, setSaving] = useState(false);
  const { path, status, steps } = recording;
  const isOpen = status === "recording" || status === "paused";

  const setStatus = (next: "recording" | "paused" | "picking") =>
    void attempt(() => call("record.status", { status: next }));
  const takeScreenshot = () => {
    const taken = steps.filter((step) => "screenshot" in step).length;
    const name = t("screenshotName", { number: taken + 1 });
    void attempt(() => call("record.add", { step: { screenshot: name } }));
  };
  const stop = async () => {
    setSaving(true);
    await attempt(async () => {
      if (purpose.for === "newTest" || purpose.for === "newFlow") {
        const as = purpose.for === "newFlow" ? "flow" : "test";
        const { file } = await call("record.save", { name, as });
        await refresh(path);
        go(screenOf(file));
      } else {
        const kept = await call("record.close", {});
        onKeep?.(kept.steps);
        go(screenOf(purpose.file));
      }
      forget();
    });
    setSaving(false);
  };

  return (
    <Card className="flex flex-wrap items-center gap-2.5 border-failed-line bg-failed-wash px-4 py-3">
      <span
        aria-hidden
        className={classNames(
          "size-3 rounded-full",
          status === "recording" ? "animate-pulse bg-[#c2410c]" : "bg-control",
        )}
      />
      <span role="status" className="font-semibold">
        {t(`status.${status}`)}
      </span>
      <RecordedTime recording={recording} receivedAt={receivedAt} />
      <span className="text-muted">{t("count", { count: steps.length })}</span>
      <span className="flex-1" />
      <Button
        size="small"
        disabled={!isOpen}
        onClick={() => setStatus(status === "paused" ? "recording" : "paused")}
      >
        {status === "paused" ? (
          <Play size={12} aria-hidden />
        ) : (
          <Pause size={12} aria-hidden />
        )}
        {t(status === "paused" ? "resume" : "pause")}
      </Button>
      <Button size="small" disabled={!isOpen} onClick={takeScreenshot}>
        <Camera size={12} aria-hidden />
        {t("screenshot")}
      </Button>
      <Button
        size="small"
        disabled={!isOpen}
        onClick={() => setStatus("picking")}
      >
        <ListChecks size={12} aria-hidden />
        {t("check")}
      </Button>
      <Button size="small" look="danger" disabled={saving} onClick={onDiscard}>
        <Trash2 size={12} aria-hidden />
        {t("discard")}
      </Button>
      <Button
        size="small"
        look="primary"
        disabled={
          saving ||
          steps.length === 0 ||
          status === "opening" ||
          (purpose.for === "append" && !onKeep)
        }
        onClick={() => void stop()}
      >
        {t("stop")}
      </Button>
    </Card>
  );
}

function DiscardDialog({ count, onClose }: { count: number; onClose(): void }) {
  const { t } = useTranslation(["recorder", "common"]);
  const { forget } = useRecording();
  const call = useCall();
  const attempt = useAttempt();
  const discard = async () => {
    onClose();
    if (await attempt(() => call("record.close", {}))) forget();
  };
  return (
    <Dialog
      title={t("discardTitle")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="danger" onClick={() => void discard()}>
            {t("discardConfirm")}
          </Button>
        </>
      }
    >
      <p>{t("discardHelp", { count })}</p>
    </Dialog>
  );
}

function ActiveRecording({
  current,
  recording,
  onKeep,
}: {
  current: CurrentRecording;
  recording: Recording;
  onKeep?: ((steps: readonly Step[]) => void) | undefined;
}) {
  const { closePick } = useRecording();
  const call = useCall();
  const attempt = useAttempt();
  const [discarding, setDiscarding] = useState(false);
  const { path, status, steps } = recording;
  const { picked, pointed, pickCount, receivedAt, resting } = current;
  return (
    <>
      <RecordingBar
        recording={recording}
        receivedAt={receivedAt}
        onKeep={onKeep}
        onDiscard={() => setDiscarding(true)}
      />
      <RecordingNotices recording={recording} />
      <div className="flex flex-wrap items-start gap-3.5">
        <div className="min-w-0 flex-[2_1_420px]">
          <RecordedSteps path={path} steps={steps} />
        </div>
        {status === "picking" && (
          <div className="min-w-0 flex-[1_1_300px]">
            <PointingPanel
              pointed={pointed}
              onCancel={() =>
                void attempt(() => call("record.status", { status: resting }))
              }
            />
          </div>
        )}
        {status !== "picking" && picked && (
          <div className="min-w-0 flex-[1_1_300px]">
            <InspectorPanel
              key={pickCount}
              path={path}
              element={picked}
              onClose={closePick}
              onAdd={(step) =>
                void attempt(async () => {
                  await call("record.add", { step });
                  closePick();
                })
              }
            />
          </div>
        )}
      </div>
      {discarding && (
        <DiscardDialog
          count={steps.length}
          onClose={() => setDiscarding(false)}
        />
      )}
    </>
  );
}

function AppendedRecording({
  path,
  file,
  ...props
}: {
  path: string;
  file: string;
  current: CurrentRecording;
  recording: Recording;
}) {
  const editor = useDraft(path, file);
  return (
    <ActiveRecording
      {...props}
      onKeep={editor.state === "ready" ? editor.appendSteps : undefined}
    />
  );
}

export function RecorderPage({
  path,
  isFlow = false,
}: {
  path: string;
  isFlow?: boolean;
}) {
  const { t } = useTranslation(["recorder", "layout"]);
  const { current } = useRecording();
  const { name, purpose, recording } = current;
  const isActive = recording?.path === path && purpose.for !== "point";
  const isAppending = purpose.for === "append";
  return (
    <>
      <PageHeader
        title={
          isActive
            ? t(isAppending ? "appendTitle" : "activeTitle", { name })
            : t(isFlow ? "idleFlowTitle" : "idleTitle")
        }
        above={t("layout:recorder")}
      >
        {!isActive && <EnvironmentSelect path={path} />}
      </PageHeader>
      {isActive && isAppending && (
        <AppendedRecording
          path={path}
          file={purpose.file}
          current={current}
          recording={recording}
        />
      )}
      {isActive && !isAppending && (
        <ActiveRecording current={current} recording={recording} />
      )}
      {!isActive && (
        <>
          <StartForm
            key={isFlow ? "flow" : "test"}
            path={path}
            isFlow={isFlow}
          />
          <RecordedSteps path={path} steps={[]} />
        </>
      )}
      <p className="text-muted">{t("help")}</p>
    </>
  );
}
