import type { TestSummary } from "@probevia/protocol";
import { Copy, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDiscardDraft } from "../../app/drafts.js";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input } from "../../components/ui/input.js";

interface TestDialogProps {
  path: string;
  test: TestSummary;
  tests: readonly TestSummary[];
  onClose(): void;
}

function DuplicateTestDialog({ path, test, tests, onClose }: TestDialogProps) {
  const { t } = useTranslation(["tests", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { go } = useNavigation();
  const id = useId();
  const [name, setName] = useState(() => {
    const taken = new Set(tests.map((other) => other.name));
    let wanted = t("copyOf", { name: test.name });
    for (let number = 2; taken.has(wanted); number += 1) {
      wanted = t("copyOfNumbered", { name: test.name, number });
    }
    return wanted;
  });
  const [saving, setSaving] = useState(false);
  const hasName = name.trim() !== "";
  const duplicate = async () => {
    setSaving(true);
    await attempt(async () => {
      const { file } = await call("tests.duplicate", {
        path,
        file: test.file,
        name: name.trim(),
      });
      await refresh(path);
      onClose();
      go({ name: "test", file });
    });
    setSaving(false);
  };
  return (
    <Dialog
      title={t("duplicateNamed", { name: test.name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            type="submit"
            form={id}
            disabled={!hasName || saving}
          >
            {t("duplicateConfirm")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (hasName && !saving) void duplicate();
        }}
      >
        <Input
          aria-label={t("duplicateName")}
          aria-invalid={!hasName}
          value={name}
          onChange={({ target }) => setName(target.value)}
        />
        {!hasName && <FieldProblem>{t("needsName")}</FieldProblem>}
        <p className="text-soft">{t("duplicateHelp")}</p>
      </form>
    </Dialog>
  );
}

function DeleteTestDialog({ path, test, tests, onClose }: TestDialogProps) {
  const { t } = useTranslation(["tests", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const discardDraft = useDiscardDraft(path);
  const { screen, go } = useNavigation();
  const { file, name } = test;
  const others = tests.filter(
    (other) => other.file === file && other.name !== name,
  );
  const remove = async () => {
    onClose();
    const deleted = await attempt(() => call("tests.delete", { path, file }));
    if (deleted) {
      discardDraft(file);
      if (screen.name === "test") go({ name: "tests" });
    }
    await refresh(path);
  };
  return (
    <Dialog
      title={t("deleteNamed", { name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="danger" onClick={() => void remove()}>
            {t("deleteConfirm")}
          </Button>
        </>
      }
    >
      <p className="[overflow-wrap:anywhere]">{t("deleteHelp", { file })}</p>
      {others.length > 0 && (
        <>
          <p>{t("deleteOthers")}</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {others.map((other) => (
              <li key={other.name} className="[overflow-wrap:anywhere]">
                {other.name}
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}

export function TestActions({
  path,
  test,
  unsaved,
  busy = false,
  size,
}: {
  path: string;
  test: TestSummary;
  unsaved: boolean;
  busy?: boolean;
  size?: "small";
}) {
  const { t } = useTranslation(["tests", "editor"]);
  const { data } = useProjectQuery("tests.list", { path });
  const [asking, setAsking] = useState<"duplicate" | "delete">();
  const { name } = test;
  const isTypeScript = test.written === "typescript";
  const dialog = {
    path,
    test,
    tests: data?.tests ?? [],
    onClose: () => setAsking(undefined),
  };
  const look = size === "small" ? "quiet" : "plain";
  return (
    <>
      <Button
        size={size}
        look={look}
        aria-label={t("duplicateNamed", { name })}
        title={
          isTypeScript
            ? t("typescriptCopy")
            : t(unsaved ? "editor:saveFirst" : "duplicate")
        }
        disabled={isTypeScript || unsaved}
        onClick={() => setAsking("duplicate")}
      >
        <Copy size={14} aria-hidden />
      </Button>
      <Button
        size={size}
        look={look}
        aria-label={t("deleteNamed", { name })}
        title={t("delete")}
        disabled={busy}
        onClick={() => setAsking("delete")}
      >
        <Trash2 size={14} aria-hidden />
      </Button>
      {asking === "duplicate" && <DuplicateTestDialog {...dialog} />}
      {asking === "delete" && <DeleteTestDialog {...dialog} />}
    </>
  );
}
