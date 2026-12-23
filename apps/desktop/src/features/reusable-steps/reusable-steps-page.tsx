import { Circle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { newFlowFile } from "../../app/draft-model.js";
import { useNewFlow, useUnsavedTests } from "../../app/drafts.js";
import { useProjectQuery } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Card, EmptyCard, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { FlowDetails } from "./flow-details.js";

interface Item {
  file: string;
  name: string;
  summary: string;
}

function FlowList({
  items,
  selected,
  isUnsaved,
}: {
  items: readonly Item[];
  selected: string | undefined;
  isUnsaved(file: string): boolean;
}) {
  const { t } = useTranslation(["flows", "editor"]);
  const { go } = useNavigation();
  return (
    <Card aria-label={t("list")} className="flex-[0_0_240px] overflow-hidden">
      <ul>
        {items.map(({ file, name, summary }) => (
          <li key={file} className="border-hairline border-b last:border-b-0">
            <button
              type="button"
              aria-current={file === selected ? "true" : undefined}
              onClick={() => go({ name: "reusableSteps", file })}
              className={classNames(
                "flex w-full flex-col gap-0.5 px-3 py-2 text-left",
                file === selected ? "bg-accent-soft" : "hover:bg-[#f0f1f3]",
              )}
            >
              <span className="font-medium [overflow-wrap:anywhere]">
                {name}
              </span>
              <span className="text-muted text-xs">{summary}</span>
              {isUnsaved(file) && (
                <Chip tone="warning">{t("editor:unsaved")}</Chip>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ReusableStepsPage({
  path,
  file,
  line,
  editing = false,
}: {
  path: string;
  file?: string | undefined;
  line?: number | undefined;
  editing?: boolean | undefined;
}) {
  const { t } = useTranslation("flows");
  const { go } = useNavigation();
  const { data: flows, error } = useProjectQuery("flows.list", { path });
  const isUnsaved = useUnsavedTests(path);
  const added = useNewFlow(path);
  const [savedFile, setSavedFile] = useState<string>();
  const countText = (count: number) => t("steps", { count });
  const items: Item[] = [
    ...(added.draft
      ? [
          {
            file: newFlowFile,
            name: added.draft.flow?.name.trim() || t("unnamed"),
            summary: countText(added.draft.steps.length),
          },
        ]
      : []),
    ...(flows ?? []).map(({ file, name, readable, steps, tests }) => ({
      file,
      name,
      summary: readable
        ? `${countText(steps.length)} · ${t("usedIn", { count: tests.length })}`
        : t("unreadable"),
    })),
  ];
  const selected = file ?? items[0]?.file;
  const isKnown = items.some((item) => item.file === selected);
  const createEmpty = () => {
    if (!added.draft) added.start(t("newName"));
    go({ name: "reusableSteps", file: newFlowFile });
  };
  const record = () => go({ name: "recorder", as: "flow" });
  const actions = (
    <>
      <Button onClick={createEmpty}>{t("createEmpty")}</Button>
      <Button look="primary" onClick={record}>
        <Circle size={12} fill="currentColor" aria-hidden />
        {t("record")}
      </Button>
    </>
  );
  return (
    <>
      <PageHeader title={t("title")}>{actions}</PageHeader>
      <p className="text-muted text-xs">{t("help")}</p>
      {error && <FailureText error={error} />}
      {flows && items.length === 0 && (
        <EmptyCard title={t("none")}>{t("noneHelp")}</EmptyCard>
      )}
      {flows && items.length > 0 && (
        <div className="flex items-start gap-3.5">
          <FlowList items={items} selected={selected} isUnsaved={isUnsaved} />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {selected !== undefined && isKnown ? (
              <FlowDetails
                key={selected}
                path={path}
                file={selected}
                flow={flows.find((flow) => flow.file === selected)}
                line={line}
                editing={editing}
                isSaved={savedFile === selected}
                onSaved={(saved) => {
                  setSavedFile(saved);
                  go({ name: "reusableSteps", file: saved });
                }}
              />
            ) : (
              <Notice tone="warning" title={t("notFound")} />
            )}
          </div>
        </div>
      )}
    </>
  );
}
