import type { TestExport, TestSummary } from "@probevia/protocol";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FileOutput } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUnsavedTests } from "../../app/drafts.js";
import {
  useCall,
  useProjectQuery,
  useProjectQueryOptions,
} from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Dialog } from "../../components/ui/dialog.js";
import { Tick } from "../../components/ui/tick.js";
import { ExportButton } from "../results/export-button.js";
import { sortedUnique } from "./filter-tests.js";
import {
  hasNeeds,
  NeedsList,
  PackedList,
  PackedRow,
  PathList,
} from "./package-parts.js";

function ExportContents({ plan }: { plan: TestExport }) {
  const { t } = useTranslation("tests");
  const { name, files, missing, needs, secrets } = plan;
  const pictures = files.filter(({ kind }) => kind === "picture").length;
  return (
    <>
      <h3 className="font-semibold">
        {t("exportFiles", { name, count: files.length })}
      </h3>
      <PackedList pictures={pictures}>
        {files.map(
          ({ path, kind }) =>
            kind !== "picture" && (
              <PackedRow key={path} path={path} kind={kind} />
            ),
        )}
      </PackedList>
      {secrets.length > 0 && (
        <Notice tone="warning" title={t("exportSecrets")}>
          <PathList
            paths={secrets.map((secret) => `${secret.name} · ${secret.file}`)}
          />
          <p>{t("exportSecretsHelp")}</p>
        </Notice>
      )}
      {missing.length > 0 && (
        <Notice tone="warning" title={t("exportMissing")}>
          <PathList paths={missing} />
          <p>{t("exportMissingHelp")}</p>
        </Notice>
      )}
      {hasNeeds(needs) && (
        <section className="flex flex-col gap-1">
          <h3 className="font-semibold">{t("exportNeeds")}</h3>
          <NeedsList needs={needs} />
          <p className="text-muted text-xs">{t("exportNeedsHelp")}</p>
        </section>
      )}
    </>
  );
}

function TestChoice({
  tests,
  chosen,
  onChange,
}: {
  tests: readonly TestSummary[];
  chosen: readonly string[];
  onChange(files: string[]): void;
}) {
  const { t } = useTranslation("tests");
  const yaml = tests.filter(({ written }) => written === "yaml");
  const files = yaml.map(({ file }) => file);
  return (
    <>
      <p className="text-soft">{t("exportHelp")}</p>
      <fieldset
        aria-label={t("exportTitle")}
        className="flex max-h-56 shrink-0 flex-col gap-1.5 overflow-y-auto rounded border border-line p-2.5"
      >
        <Tick
          label={t("exportAll")}
          checked={chosen.length === files.length}
          onChange={(all) => onChange(all ? files : [])}
        />
        {yaml.map(({ file, name }) => (
          <Tick
            key={file}
            label={name}
            checked={chosen.includes(file)}
            onChange={(checked) =>
              onChange(
                files.filter((other) =>
                  other === file ? checked : chosen.includes(other),
                ),
              )
            }
          />
        ))}
      </fieldset>
      {yaml.length < tests.length && (
        <p className="text-muted text-xs">{t("exportTypescript")}</p>
      )}
    </>
  );
}

function ExportTestsDialog({
  path,
  only,
  onClose,
}: {
  path: string;
  only: TestSummary | undefined;
  onClose(): void;
}) {
  const { t } = useTranslation(["tests", "common"]);
  const call = useCall();
  const queryOptions = useProjectQueryOptions();
  const isUnsaved = useUnsavedTests(path);
  const { data } = useProjectQuery("tests.list", { path });
  const [chosen, setChosen] = useState<string[]>([]);
  const files = only ? [only.file] : chosen;
  const isEmpty = files.length === 0;
  const {
    data: plan,
    error,
    isPlaceholderData,
  } = useQuery({
    ...queryOptions("tests.exportPlan", { path, files }),
    ...(isEmpty ? { enabled: false } : {}),
    placeholderData: keepPreviousData,
  });
  const shown = isEmpty || error ? undefined : plan;
  return (
    <Dialog
      title={only ? t("exportNamed", { name: only.name }) : t("exportTitle")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:close")}</Button>
          <ExportButton
            key={files.join("\n")}
            look="primary"
            name={shown?.name ?? ""}
            label={t("exportSave")}
            disabled={!shown || isPlaceholderData}
            onSave={(to) => call("tests.export", { path, files, to })}
          />
        </>
      }
    >
      {!only && (
        <TestChoice
          tests={data?.tests ?? []}
          chosen={chosen}
          onChange={setChosen}
        />
      )}
      {!isEmpty && error && (
        <div role="alert" className="text-failed">
          <FailureText error={error} />
        </div>
      )}
      {files.some(isUnsaved) && (
        <Notice tone="warning" title={t("exportUnsaved")} />
      )}
      {shown && <ExportContents plan={shown} />}
    </Dialog>
  );
}

export function ExportTestsButton({
  path,
  only,
  unsaved = false,
}: {
  path: string;
  only?: TestSummary;
  unsaved?: boolean;
}) {
  const { t } = useTranslation(["tests", "editor"]);
  const { data } = useProjectQuery("tests.list", { path });
  const [exporting, setExporting] = useState(false);
  const candidates = only ? [only] : (data?.tests ?? []);
  const isCode =
    candidates.length > 0 &&
    sortedUnique(candidates.map(({ written }) => written)).join() ===
      "typescript";
  return (
    <>
      <Button
        disabled={isCode || unsaved || candidates.length === 0}
        title={
          isCode
            ? t("exportTypescript")
            : unsaved
              ? t("editor:saveFirst")
              : undefined
        }
        onClick={() => setExporting(true)}
      >
        <FileOutput size={14} aria-hidden />
        {t("export")}
      </Button>
      {exporting && (
        <ExportTestsDialog
          path={path}
          only={only}
          onClose={() => setExporting(false)}
        />
      )}
    </>
  );
}
