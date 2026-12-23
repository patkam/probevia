import { Redo2, Undo2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { OpenDraft } from "../../app/drafts.js";
import { Button } from "../../components/ui/button.js";

const isMac = () => /mac/i.test(navigator.platform);

type KeyPress = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
>;

const isLatin = (key: string) => /^[a-z]$/i.test(key);

export function historyKey(
  { key, code, ctrlKey, metaKey, shiftKey, altKey }: KeyPress,
  mac: boolean,
): "undo" | "redo" | undefined {
  const [wanted, other] = mac ? [metaKey, ctrlKey] : [ctrlKey, metaKey];
  if (!wanted || other || altKey) return undefined;
  const letter = isLatin(key)
    ? key.toLowerCase()
    : code.replace(/^Key/, "").toLowerCase();
  if (letter === "z") return shiftKey ? "redo" : "undo";
  return letter === "y" && !mac && !shiftKey ? "redo" : undefined;
}

export function UndoButtons({
  editor,
}: {
  editor: Pick<OpenDraft, "undo" | "redo">;
}) {
  const { t } = useTranslation("editor");
  const { undo, redo } = editor;
  const latest = useRef(editor);
  useEffect(() => {
    latest.current = editor;
  });
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      const wanted = historyKey(event, isMac());
      const { target } = event;
      const isElsewhere =
        target instanceof Element &&
        target.closest('[role="dialog"], [data-own-undo]') !== null;
      if (!wanted || isElsewhere) return;
      event.preventDefault();
      latest.current[wanted]?.();
    };
    document.addEventListener("keydown", pressed);
    return () => document.removeEventListener("keydown", pressed);
  }, []);
  const mac = isMac();
  return (
    <>
      <Button
        disabled={!undo}
        title={mac ? "⌘Z" : "Ctrl+Z"}
        onClick={() => undo?.()}
      >
        <Undo2 size={14} aria-hidden />
        {t("undo")}
      </Button>
      <Button
        disabled={!redo}
        title={mac ? "⇧⌘Z" : "Ctrl+Y"}
        onClick={() => redo?.()}
      >
        <Redo2 size={14} aria-hidden />
        {t("redo")}
      </Button>
    </>
  );
}
