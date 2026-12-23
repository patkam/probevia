import type { PoolSummary } from "@probevia/protocol";
import { poolNameSchema } from "@probevia/schema";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";

export interface Imported {
  pool: string;
  added: number;
  repeated: number;
}

export function PoolImport({
  path,
  environment,
  pool,
  onDone,
  onClose,
}: {
  path: string;
  environment: string | undefined;
  pool: PoolSummary | undefined;
  onDone(imported: Imported): void;
  onClose(): void;
}) {
  const { t } = useTranslation(["pools", "common"]);
  const id = useId();
  const call = useCall();
  const refresh = useRefreshProject();
  const platform = usePlatform();
  const [typedName, setTypedName] = useState("");
  const [text, setText] = useState("");
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const name = pool?.name ?? typedName.trim();
  const isNamed = poolNameSchema.safeParse(name).success;
  const columns = pool?.columns.map((column) => column.name) ?? ["code"];
  const sample = columns.map((column) => `${column}-1`);

  const add = async (source: { text: string } | { file: string }) => {
    setBusy(true);
    setFailure(undefined);
    try {
      const { added, repeated } = await call("pool.import", {
        path,
        pool: name,
        source,
        ...(environment === undefined ? {} : { environment }),
      });
      await refresh(path);
      onDone({ pool: name, added, repeated });
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };
  const choose = async () => {
    const file = await platform.pickCsvFile(t("chooseTitle"));
    if (file !== undefined) await add({ file });
  };

  return (
    <form
      aria-label={t("importCsv")}
      onSubmit={(event) => {
        event.preventDefault();
        void add({ text });
      }}
      className="flex flex-col gap-1.5 rounded border border-line bg-[#fafafb] p-2.5"
    >
      {!pool && (
        <>
          <label htmlFor={`${id}-name`} className="text-soft text-xs">
            {t("name")}
          </label>
          <Input
            id={`${id}-name`}
            value={typedName}
            aria-invalid={name !== "" && !isNamed}
            onChange={({ target }) => setTypedName(target.value)}
            className="max-w-[280px] font-mono"
          />
          {name !== "" && !isNamed ? (
            <FieldProblem>{t("badName")}</FieldProblem>
          ) : (
            <span className="text-muted text-xs">{t("nameHelp")}</span>
          )}
        </>
      )}
      <label htmlFor={`${id}-csv`} className="text-soft text-xs">
        {t(pool ? "paste" : "pasteNew")}
      </label>
      <TextArea
        id={`${id}-csv`}
        rows={4}
        value={text}
        placeholder={`${columns.join(",")}\n${sample.join(",")}`}
        onChange={({ target }) => {
          setText(target.value);
          setFailure(undefined);
        }}
        className="font-mono"
      />
      {failure !== undefined && (
        <div role="alert" className="text-failed text-xs">
          <FailureText error={failure} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          look="primary"
          disabled={busy || !isNamed || text.trim() === ""}
        >
          {t("import")}
        </Button>
        <Button disabled={busy || !isNamed} onClick={() => void choose()}>
          {t("chooseFile")}
        </Button>
        <Button look="quiet" onClick={onClose}>
          {t("common:cancel")}
        </Button>
      </div>
    </form>
  );
}
