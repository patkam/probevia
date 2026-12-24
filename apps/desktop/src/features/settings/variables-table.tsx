import type { EnvironmentSettings, SecretState } from "@probevia/protocol";
import { looksSecret, type Scalar, secretBehind } from "@probevia/schema";
import { Plus } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input, SavedInput } from "../../components/ui/input.js";
import { Cell, HeadCell, Table } from "../../components/ui/table.js";
import { useChecks } from "../projects/checks.js";
import { RemoveButton, type Save } from "./parts.js";

function sameKind(text: string, former: Scalar | undefined): Scalar {
  if (
    typeof former === "number" &&
    text !== "" &&
    !Number.isNaN(Number(text))
  ) {
    return Number(text);
  }
  if (typeof former === "boolean" && ["true", "false"].includes(text)) {
    return text === "true";
  }
  return text;
}

function SecretInput({
  label,
  hint,
  disabled,
  onSave,
}: {
  label: string;
  hint: string;
  disabled: boolean;
  onSave(value: string): Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const saving = useRef(false);
  const save = async () => {
    if (draft === "" || saving.current) return;
    saving.current = true;
    if (await onSave(draft)) setDraft("");
    saving.current = false;
  };
  return (
    <Input
      type="password"
      autoComplete="new-password"
      aria-label={label}
      placeholder={hint}
      disabled={disabled}
      value={draft}
      onChange={({ target }) => setDraft(target.value)}
      onBlur={save}
      onKeyDown={({ key }) => {
        if (key === "Enter") void save();
        if (key === "Escape") setDraft("");
      }}
    />
  );
}

function useSecretHint(environment: string) {
  const { t } = useTranslation(["settings", "common"]);
  return (secret: SecretState | undefined) => {
    if (secret?.isOnComputer) return t("secretOnComputer");
    if (secret?.ownIn.includes(environment)) return t("secretKept");
    return secret && !secret.missingIn.includes(environment)
      ? t("secretShared")
      : t("secretMissing");
  };
}

function Row({
  name,
  value,
  secret,
  remove,
}: {
  name: ReactNode;
  value: ReactNode;
  secret: ReactNode;
  remove?: ReactNode;
}) {
  return (
    <tr>
      <Cell className="select-text font-mono [overflow-wrap:anywhere]">
        {name}
      </Cell>
      <Cell>{value}</Cell>
      <Cell>{secret}</Cell>
      <Cell className="px-1">{remove}</Cell>
    </tr>
  );
}

function NewVariable({
  environment,
  taken,
  onAdd,
}: {
  environment: string;
  taken: readonly string[];
  onAdd(name: string, value: string, isSecret: boolean): Promise<boolean>;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const checks = useChecks();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [ticked, setTicked] = useState(false);
  const [tried, setTried] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLTableRowElement>(null);
  const adding = useRef(false);
  const problem = checks.variableName(name, taken);
  const mustHide = looksSecret(name);
  const isSecret = ticked || mustHide;
  const add = async () => {
    setTried(problem !== undefined);
    if (problem !== undefined || adding.current) return false;
    adding.current = true;
    const added = await onAdd(name.trim(), value, isSecret);
    adding.current = false;
    if (!added) return false;
    setName("");
    setValue("");
    setTicked(false);
    return true;
  };
  const addAndContinue = async () => {
    const added = await add();
    const isStillHere = row.current?.contains(document.activeElement);
    if (added && isStillHere) nameInput.current?.focus();
  };
  return (
    <tr
      ref={row}
      onBlur={({ currentTarget, relatedTarget }) => {
        const isInside = currentTarget.contains(relatedTarget);
        if (!isInside && name !== "" && value !== "") void add();
      }}
      onKeyDown={({ key, target }) => {
        const isField = target instanceof HTMLInputElement;
        if (key === "Enter" && isField) void addAndContinue();
      }}
    >
      <Cell className="align-top">
        <span className="flex flex-col gap-1">
          <Input
            ref={nameInput}
            aria-label={t("variableName", { environment })}
            placeholder={t("newVariable")}
            aria-invalid={tried && problem !== undefined}
            className="font-mono"
            value={name}
            onChange={({ target }) => setName(target.value)}
          />
          {tried && problem !== undefined && (
            <FieldProblem>{problem}</FieldProblem>
          )}
        </span>
      </Cell>
      <Cell className="align-top">
        <Input
          type={isSecret ? "password" : "text"}
          autoComplete={isSecret ? "new-password" : "off"}
          aria-label={t("variableValue", { environment })}
          placeholder={t("common:value")}
          value={value}
          onChange={({ target }) => setValue(target.value)}
        />
      </Cell>
      <Cell>
        <input
          type="checkbox"
          aria-label={t("newIsSecret", { environment })}
          title={mustHide ? t("mustBeSecret") : undefined}
          disabled={mustHide}
          checked={isSecret}
          onChange={({ target }) => setTicked(target.checked)}
        />
      </Cell>
      <Cell className="px-1">
        <Button
          look="quiet"
          aria-label={t("addVariable")}
          title={t("addVariable")}
          onClick={() => void addAndContinue()}
        >
          <Plus size={14} aria-hidden />
        </Button>
      </Cell>
    </tr>
  );
}

function RevealDialog({
  name,
  onClose,
  onConfirm,
}: {
  name: string;
  onClose(): void;
  onConfirm(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  return (
    <Dialog
      title={t("makePlainTitle", { name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="primary" onClick={onConfirm}>
            {t("makePlain")}
          </Button>
        </>
      }
    >
      {t("makePlainHelp", { name })}
    </Dialog>
  );
}

export function VariablesTable({
  path,
  environment: { name: environment, variables },
  secrets,
  save,
}: {
  path: string;
  environment: EnvironmentSettings;
  secrets: readonly SecretState[];
  save: Save;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const hintOf = useSecretHint(environment);
  const [revealing, setRevealing] = useState<string>();
  const known = new Map(secrets.map((secret) => [secret.name, secret]));
  const backing = new Set(Object.values(variables).map(secretBehind));
  const usedDirectly = secrets.filter(
    ({ name, usedIn }) => usedIn.includes(environment) && !backing.has(name),
  );
  const placeOf = (name: string) =>
    ["environments", environment, "variables", name] as [
      "environments",
      ...string[],
    ];
  const saveSecretVariable = (name: string, value?: string) =>
    attempt(async () => {
      await call("variable.saveSecret", {
        path,
        environment,
        name,
        ...(value === undefined ? {} : { value }),
      });
      await refresh(path);
    });
  const saveSecret = (name: string, value: string) =>
    attempt(async () => {
      await call("secret.save", { path, environment, name, value });
      await refresh(path);
    });
  const labelOf = (name: string) => t("valueOf", { name, environment });
  const tickLabel = (name: string) => t("isSecret", { name, environment });
  return (
    <Table aria-label={t("variablesOf", { environment })}>
      <colgroup>
        <col className="w-[34%]" />
        <col />
        <col className="w-[64px]" />
        <col className="w-[48px]" />
      </colgroup>
      <thead>
        <tr>
          <HeadCell>{t("variable")}</HeadCell>
          <HeadCell>{t("common:value")}</HeadCell>
          <HeadCell>{t("secret")}</HeadCell>
          <HeadCell aria-label={t("remove")} />
        </tr>
      </thead>
      <tbody>
        {Object.entries(variables).map(([name, value]) => {
          const secret = secretBehind(value);
          const isSecret = secret !== undefined;
          const state = isSecret ? known.get(secret) : undefined;
          return (
            <Row
              key={name}
              name={name}
              value={
                isSecret ? (
                  <SecretInput
                    label={labelOf(name)}
                    hint={hintOf(state)}
                    disabled={state?.isOnComputer ?? false}
                    onSave={(text) => saveSecretVariable(name, text)}
                  />
                ) : (
                  <SavedInput
                    aria-label={labelOf(name)}
                    value={String(value)}
                    onSave={(text) =>
                      save({
                        path: placeOf(name),
                        value: sameKind(text, value),
                      })
                    }
                  />
                )
              }
              secret={
                <input
                  type="checkbox"
                  aria-label={tickLabel(name)}
                  title={
                    isSecret && looksSecret(name)
                      ? t("mustBeSecret")
                      : undefined
                  }
                  disabled={isSecret && looksSecret(name)}
                  checked={isSecret}
                  onChange={() =>
                    isSecret
                      ? setRevealing(name)
                      : void saveSecretVariable(name)
                  }
                />
              }
              remove={
                <RemoveButton
                  name={name}
                  onClick={() => void save({ path: placeOf(name) })}
                />
              }
            />
          );
        })}
        {usedDirectly.map((secret) => {
          const name = `env.${secret.name}`;
          return (
            <Row
              key={name}
              name={name}
              value={
                <SecretInput
                  label={labelOf(name)}
                  hint={hintOf(secret)}
                  disabled={secret.isOnComputer}
                  onSave={(text) => saveSecret(secret.name, text)}
                />
              }
              secret={
                <input
                  type="checkbox"
                  aria-label={tickLabel(name)}
                  title={t("alwaysSecret")}
                  disabled
                  checked
                />
              }
            />
          );
        })}
        <NewVariable
          environment={environment}
          taken={Object.keys(variables)}
          onAdd={(name, value, isSecret) =>
            isSecret
              ? saveSecretVariable(name, value === "" ? undefined : value)
              : save({ path: placeOf(name), value: value.trim() })
          }
        />
      </tbody>
      {revealing !== undefined && (
        <RevealDialog
          name={revealing}
          onClose={() => setRevealing(undefined)}
          onConfirm={() => {
            setRevealing(undefined);
            void save({ path: placeOf(revealing), value: "" });
          }}
        />
      )}
    </Table>
  );
}
