import type { PickedElement } from "@probevia/protocol";
import { isEnabled, type Locator, type Step } from "@probevia/schema";
import { Circle, Crosshair } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDebugOf } from "../../app/debugging.js";
import {
  type DraftStep,
  isCompleteStep,
  newFlowFile,
  stepsIn,
} from "../../app/draft-model.js";
import type { OpenDraft } from "../../app/drafts.js";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { useRecording } from "../../app/recording.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { InspectorPanel, PointingPanel } from "../inspector/inspector-panel.js";
import { textCheckLocator } from "../inspector/locator-text.js";
import { useOpenBrowser } from "../recorder/open-browser.js";
import { RecordingNotices } from "../recorder/recording-notices.js";
import { kindOf, locatorOf, withLocator } from "./step-kinds.js";

const placeOf = (file: string) => (file === newFlowFile ? {} : { file });

const playable = (items: readonly DraftStep[]): Step[] =>
  items
    .map(({ step }) => step)
    .filter((step) => isEnabled(step) && isCompleteStep(step));

export function usePointing(path: string, editor: OpenDraft) {
  const { draft, opened } = editor;
  const { file, name } = opened;
  const { current } = useRecording();
  const call = useCall();
  const attempt = useAttempt();
  const openBrowser = useOpenBrowser(path);
  const debug = useDebugOf(path, editor);
  const { purpose, recording } = current;
  const status = recording?.status ?? "opening";
  const isShown =
    !debug.isOpen &&
    purpose.for === "point" &&
    purpose.file === file &&
    (recording === undefined || recording.path === path);
  const isOpen = isShown && status !== "closed";
  const selectedAt = draft.steps.findIndex(({ id }) => id === draft.selected);

  const point = async (stepsBefore: number) => {
    if (debug.isOpen) {
      await debug.pick(true);
      return;
    }
    if (isOpen) {
      await attempt(() => call("record.status", { status: "picking" }));
      return;
    }
    const replay = playable(draft.steps.slice(0, stepsBefore));
    await openBrowser(
      name,
      { ...placeOf(file), replay },
      { for: "point", file },
    );
  };
  return {
    isShown,
    isOpen,
    isBusy: debug.isOpen ? !debug.isPaused : isOpen && status === "opening",
    isRecording: recording !== undefined && purpose.for !== "point",
    pointAfterSelected: () =>
      point(selectedAt === -1 ? draft.steps.length : selectedAt + 1),
    pointForSelected: () => point(selectedAt),
  };
}

export function BrowserButtons({
  path,
  editor,
}: {
  path: string;
  editor: OpenDraft;
}) {
  const { t } = useTranslation("editor");
  const { go } = useNavigation();
  const openBrowser = useOpenBrowser(path);
  const { isBusy, isRecording, pointAfterSelected } = usePointing(path, editor);
  const { draft, opened } = editor;
  const { file, name } = opened;
  const title = isRecording ? t("recordingNow") : undefined;
  const append = () => {
    const before = draft.steps.filter(({ phase }) => phase !== "afterEach");
    go({ name: "recorder" });
    void openBrowser(
      name,
      { ...placeOf(file), replay: playable(before) },
      { for: "append", file },
    );
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button
        disabled={isBusy || isRecording}
        title={title}
        onClick={() => void pointAfterSelected()}
      >
        <Crosshair size={14} aria-hidden />
        {t("point")}
      </Button>
      <Button disabled={isBusy || isRecording} title={title} onClick={append}>
        <Circle size={12} fill="currentColor" aria-hidden />
        {t("append")}
      </Button>
    </div>
  );
}

function useReplaceElement(editor: OpenDraft, element: PickedElement) {
  const { draft, changeStep } = editor;
  const selected = draft.steps.find(({ id }) => id === draft.selected);
  if (!selected || !locatorOf(selected.step)) return undefined;
  const { id, phase, step } = selected;
  const kind = kindOf(step);
  const needsOther = kind === "checkText" || kind === "checkValue";
  const usable = (locator: Locator) =>
    needsOther ? textCheckLocator(locator) : locator;
  const { thumbnail: _former, ...others } = step;
  const { thumbnail } = element;
  return {
    number: stepsIn(draft.steps, phase).indexOf(selected) + 1,
    usable,
    replace: (locator: Locator) =>
      changeStep(id, {
        ...withLocator(others as Step, locator),
        ...(thumbnail === undefined ? {} : { thumbnail }),
      }),
  };
}

export function PickedPanel({
  path,
  editor,
  element,
  onClose,
}: {
  path: string;
  editor: OpenDraft;
  element: PickedElement;
  onClose(): void;
}) {
  const { t } = useTranslation("editor");
  const replacement = useReplaceElement(editor, element);
  return (
    <InspectorPanel
      path={path}
      element={element}
      onClose={onClose}
      onAdd={(step) => {
        editor.addSteps([step]);
        onClose();
      }}
    >
      {(locator) => {
        const usable = replacement?.usable(locator);
        return (
          replacement &&
          usable && (
            <Button
              onClick={() => {
                replacement.replace(usable);
                onClose();
              }}
            >
              {t("useForStep", { number: replacement.number })}
            </Button>
          )
        );
      }}
    </InspectorPanel>
  );
}

export function PointingSession({
  path,
  editor,
}: {
  path: string;
  editor: OpenDraft;
}) {
  const { t } = useTranslation(["editor", "recorder"]);
  const { current, closePick, forget } = useRecording();
  const call = useCall();
  const attempt = useAttempt();
  const { isShown, isOpen, isBusy, pointAfterSelected } = usePointing(
    path,
    editor,
  );
  const { picked, pointed, pickCount, recording } = current;
  if (!isShown) return null;
  const closeBrowser = () =>
    void attempt(async () => {
      await call("record.close", {});
      forget();
    });
  if (isOpen && recording?.status === "picking") {
    return (
      <PointingPanel
        pointed={pointed}
        onCancel={() =>
          void attempt(() => call("record.status", { status: "paused" }))
        }
      />
    );
  }
  return (
    <>
      <Card
        aria-label={t("pointBrowser")}
        className="flex flex-wrap items-center gap-1.5 p-3.5"
      >
        <span role="status" className="flex-1">
          {t(
            isBusy
              ? "pointOpening"
              : isOpen
                ? "pointOpen"
                : "recorder:status.closed",
          )}
        </span>
        {isOpen && !isBusy && (
          <Button size="small" onClick={() => void pointAfterSelected()}>
            {t("pointAgain")}
          </Button>
        )}
        {!isBusy && (
          <Button size="small" onClick={closeBrowser}>
            {t(isOpen ? "closeBrowser" : "closePointing")}
          </Button>
        )}
      </Card>
      {recording && <RecordingNotices recording={recording} />}
      {picked && (
        <PickedPanel
          key={pickCount}
          path={path}
          editor={editor}
          element={picked}
          onClose={closePick}
        />
      )}
    </>
  );
}
