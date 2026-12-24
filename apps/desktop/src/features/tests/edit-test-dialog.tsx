import type { TestSummary } from "@probevia/protocol";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input } from "../../components/ui/input.js";

interface EditTestDialogProps {
  path: string;
  test: TestSummary;
  suites: readonly string[];
  onClose(): void;
}

const withTag = (tags: readonly string[], text: string) => [
  ...new Set([...tags, text.trim().replace(/^#/, "")].filter(Boolean)),
];

export function EditTestDialog({
  path,
  test,
  suites,
  onClose,
}: EditTestDialogProps) {
  const { t } = useTranslation(["tests", "common", "errors"]);
  const call = useCall();
  const refresh = useRefreshProject();
  const { screen, go } = useNavigation();
  const id = useId();
  const [name, setName] = useState(test.name);
  const [tags, setTags] = useState<readonly string[]>(test.tags);
  const [newTag, setNewTag] = useState("");
  const [suite, setSuite] = useState(test.suite);
  const [failure, setFailure] = useState<unknown>();
  const { file } = test;
  const isTypeScript = test.written === "typescript";
  const hasName = name.trim() !== "";
  const addTag = () => {
    setTags(withTag(tags, newTag));
    setNewTag("");
  };
  const save = async () => {
    if (!hasName) return;
    try {
      if (name.trim() !== test.name) {
        await call("tests.rename", { path, file, name: name.trim() });
      }
      const wanted = withTag(tags, newTag);
      if (wanted.join("\n") !== test.tags.join("\n")) {
        await call("tests.setTags", { path, file, tags: wanted });
      }
      if (suite.trim() !== test.suite) {
        const moved = await call("tests.move", { path, file, suite });
        if (screen.name === "test") go({ name: "test", file: moved.file });
      }
      await refresh(path);
      onClose();
    } catch (error) {
      setFailure(error);
      await refresh(path);
    }
  };
  return (
    <Dialog
      title={t("editTitle")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            disabled={!hasName}
            onClick={() => void save()}
          >
            {t("common:save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`}>{t("column.name")}</label>
        <Input
          id={`${id}-name`}
          value={name}
          disabled={isTypeScript}
          aria-invalid={!hasName}
          onChange={({ target }) => setName(target.value)}
          onKeyDown={({ key }) => key === "Enter" && void save()}
        />
        {!hasName && <FieldProblem>{t("needsName")}</FieldProblem>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-tag`}>{t("tags")}</label>
        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <li
                key={tag}
                className="inline-flex items-center rounded-[3px] bg-hairline pl-1.5 text-xs"
              >
                {`#${tag}`}
                {!isTypeScript && (
                  <button
                    type="button"
                    aria-label={t("common:removeItem", { name: `#${tag}` })}
                    onClick={() => setTags(tags.filter((item) => item !== tag))}
                    className="flex size-6 items-center justify-center"
                  >
                    <X size={12} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {isTypeScript ? (
          <span className="text-muted text-xs">{t("typescriptTags")}</span>
        ) : (
          <>
            <div className="flex gap-1.5">
              <Input
                id={`${id}-tag`}
                value={newTag}
                onChange={({ target }) => setNewTag(target.value)}
                onKeyDown={({ key }) => key === "Enter" && addTag()}
              />
              <Button onClick={addTag}>{t("addTag")}</Button>
            </div>
            <span className="text-muted text-xs">{t("tagsHelp")}</span>
          </>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-suite`}>{t("suite")}</label>
        <Input
          id={`${id}-suite`}
          list={`${id}-suites`}
          value={suite}
          onChange={({ target }) => setSuite(target.value)}
        />
        <datalist id={`${id}-suites`}>
          {suites.filter(Boolean).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <span className="text-muted text-xs">{t("suiteHelp")}</span>
      </div>
      {failure !== undefined && (
        <Notice tone="failed" title={t("errors:title")}>
          <FailureText error={failure} />
        </Notice>
      )}
    </Dialog>
  );
}
