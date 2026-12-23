import type { TestData } from "@probevia/protocol";
import type { DataSource } from "@probevia/schema";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useCall,
  useProjectQuery,
  useProjectQueryOptions,
  useRefreshProject,
} from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Dialog } from "../../components/ui/dialog.js";
import { SavedInput } from "../../components/ui/input.js";
import { Select } from "../../components/ui/select.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";

const noFile = "";
const narrowestColumn = 100;
const rowEnds = 90;

function useEditTable(path: string, data: DataSource) {
  const call = useCall();
  const attempt = useAttempt();
  const queries = useQueryClient();
  const { queryKey } = useProjectQueryOptions()("data.open", { path, data });
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const edit = (change: (table: TestData) => Promise<TestData>) => {
    const next = turn.current.then(async () => {
      const table = queries.getQueryData<TestData>(queryKey);
      if (!table) return;
      await queries.cancelQueries({ queryKey });
      const saved = await attempt(async () =>
        queries.setQueryData(queryKey, await change(table)),
      );
      if (!saved) await queries.invalidateQueries({ queryKey });
    });
    turn.current = next;
    return next;
  };
  return {
    setCell: (index: number, column: string, value: string) =>
      edit(({ rows, version }) => {
        const place = { path, data, version };
        const row = rows[index];
        return row
          ? call("data.setCell", { ...place, row: row.number, column, value })
          : call("data.addRow", { ...place, values: { [column]: value } });
      }),
    removeRow: (row: number) =>
      edit(({ version }) =>
        call("data.removeRow", { path, data, version, row }),
      ),
  };
}

function DataTable({
  path,
  data,
  table,
  shownRow,
}: {
  path: string;
  data: DataSource;
  table: TestData;
  shownRow: number | undefined;
}) {
  const { t } = useTranslation(["tests", "common"]);
  const { setCell, removeRow } = useEditTable(path, data);
  const [removing, setRemoving] = useState<number>();
  const shown = useRef<HTMLTableRowElement>(null);
  const { columns, rows, readOnly, growable } = table;
  useEffect(() => {
    if (shownRow !== undefined) {
      shown.current?.scrollIntoView?.({ block: "center" });
    }
  }, [shownRow]);
  const places = growable ? [...rows, undefined] : rows;
  return (
    <>
      <div data-own-undo className="overflow-x-auto">
        <Table
          aria-label={t("data")}
          style={{ minWidth: columns.length * narrowestColumn + rowEnds }}
        >
          <thead>
            <tr>
              <HeadCell className="w-12">{t("dataRow")}</HeadCell>
              {columns.map(({ name }) => (
                <HeadCell key={name} className="truncate font-mono">
                  {name}
                </HeadCell>
              ))}
              {growable && (
                <HeadCell className="w-11">
                  <span className="sr-only">{t("column.actions")}</span>
                </HeadCell>
              )}
            </tr>
          </thead>
          <tbody>
            {places.map((row, index) => {
              const number = index + 1;
              const isShown = number === shownRow;
              const rowName = row
                ? t("dataRowNumber", { number })
                : t("newRow");
              return (
                <tr
                  // biome-ignore lint/suspicious/noArrayIndexKey: a new row keeps the focus when it gets a number
                  key={index}
                  ref={isShown ? shown : undefined}
                  aria-current={isShown ? "true" : undefined}
                  className={classNames(isShown && "bg-warning-soft")}
                >
                  <Cell className="text-muted">{row ? number : "+"}</Cell>
                  {columns.map(({ name, isSecret }) => {
                    const value = row?.values[name] ?? "";
                    const hasLines = value.includes("\n");
                    return (
                      <Cell key={name} className="px-1 py-1">
                        <SavedInput
                          aria-label={`${rowName} ${name}`}
                          className="font-mono"
                          type={isSecret ? "password" : "text"}
                          disabled={readOnly !== false || hasLines}
                          title={hasLines ? t("severalLines") : undefined}
                          value={value}
                          onSave={(next) => setCell(index, name, next)}
                        />
                      </Cell>
                    );
                  })}
                  {growable && (
                    <Cell className="px-1 py-1">
                      {row && (
                        <Button
                          size="small"
                          look="quiet"
                          aria-label={t("removeRow", { number })}
                          title={t("removeRow", { number })}
                          onClick={() => setRemoving(number)}
                        >
                          <Trash2 size={14} aria-hidden />
                        </Button>
                      )}
                    </Cell>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
      {readOnly && <p className="text-muted text-xs">{t("hasFormulas")}</p>}
      {!readOnly && !growable && (
        <p className="text-muted text-xs">{t("rowsInExcel")}</p>
      )}
      {removing !== undefined && (
        <Dialog
          title={t("removeRow", { number: removing })}
          onClose={() => setRemoving(undefined)}
          footer={
            <>
              <Button onClick={() => setRemoving(undefined)}>
                {t("common:cancel")}
              </Button>
              <Button
                look="danger"
                onClick={() => {
                  setRemoving(undefined);
                  void removeRow(removing);
                }}
              >
                {t("removeRowConfirm")}
              </Button>
            </>
          }
        >
          <p>{t("removeRowHelp", { file: table.file })}</p>
        </Dialog>
      )}
    </>
  );
}

function ChosenData({
  path,
  data,
  shownRow,
  onChoose,
}: {
  path: string;
  data: DataSource;
  shownRow: number | undefined;
  onChoose(data: DataSource): void;
}) {
  const { t } = useTranslation("tests");
  const { data: table, error } = useProjectQuery("data.open", { path, data });
  if (error) {
    return (
      <Notice tone="failed" title={t("dataBroken")}>
        <FailureText error={error} />
      </Notice>
    );
  }
  if (!table) return null;
  return (
    <>
      {table.sheets.length > 1 && (
        <Select
          label={t("sheet")}
          className="self-start"
          value={table.sheet ?? ""}
          options={table.sheets.map((name) => ({
            value: name,
            label: t("sheetNamed", { name }),
          }))}
          onChange={(sheet) => onChoose({ file: data.file, sheet })}
        />
      )}
      <DataTable
        key={JSON.stringify(data)}
        path={path}
        data={data}
        table={table}
        shownRow={shownRow}
      />
    </>
  );
}

export function TestDataPanel({
  path,
  file,
  data,
  shownRow,
}: {
  path: string;
  file: string;
  data: DataSource | undefined;
  shownRow: number | undefined;
}) {
  const { t } = useTranslation("tests");
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { data: found } = useProjectQuery("data.files", { path });
  if (!found) return null;
  const files = [...new Set([...(data ? [data.file] : []), ...found.files])];
  const choose = (next: DataSource | null) =>
    attempt(async () => {
      await call("test.setData", { path, file, data: next });
      await refresh(path);
    });
  return (
    <section
      aria-label={t("data")}
      className="mt-3 flex min-w-0 flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="font-semibold">{t("data")}</h2>
        {files.length > 0 && (
          <Select
            label={t("dataFile")}
            value={data?.file ?? noFile}
            options={[
              { value: noFile, label: t("noData") },
              ...files.map((name) => ({ value: name, label: name })),
            ]}
            onChange={(name) =>
              void choose(name === noFile ? null : { file: name })
            }
          />
        )}
        {data && (
          <span className="ml-auto text-muted text-xs">{t("oncePerRow")}</span>
        )}
      </div>
      {data ? (
        <ChosenData
          path={path}
          data={data}
          shownRow={shownRow}
          onChoose={(next) => void choose(next)}
        />
      ) : (
        <p className="text-muted text-xs">
          {t(files.length > 0 ? "dataHelp" : "noDataFiles")}
        </p>
      )}
    </section>
  );
}
