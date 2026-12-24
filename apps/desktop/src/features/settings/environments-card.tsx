import type {
  ConfigChange,
  EnvironmentSettings,
  ProjectSettings,
} from "@probevia/protocol";
import { Copy, Trash2 } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { classNames } from "../../components/ui/class-names.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input, SavedInput } from "../../components/ui/input.js";
import { useChecks } from "../projects/checks.js";
import { Line, NewEntry, type SectionProps } from "./parts.js";
import { SharedSecrets } from "./shared-secrets.js";
import { VariablesTable } from "./variables-table.js";

function RemoveEnvironmentDialog({
  name,
  onClose,
  onRemove,
}: {
  name: string;
  onClose(): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  return (
    <Dialog
      title={t("removeTitle", { name })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button look="danger" onClick={onRemove}>
            {t("removeConfirm")}
          </Button>
        </>
      }
    >
      {t("removeHelp", { name })}
    </Dialog>
  );
}

function copyNameOf(name: string, taken: readonly string[]): string {
  const wanted = `${name}-copy`;
  let chosen = wanted;
  for (let number = 2; taken.includes(chosen); number += 1) {
    chosen = `${wanted}-${number}`;
  }
  return chosen;
}

function CopyEnvironmentDialog({
  path,
  from,
  taken,
  onClose,
  onCopied,
}: {
  path: string;
  from: string;
  taken: readonly string[];
  onClose(): void;
  onCopied(name: string): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const checks = useChecks();
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const id = useId();
  const [name, setName] = useState(copyNameOf(from, taken));
  const problem = checks.newName(name, taken);
  const copy = () =>
    attempt(async () => {
      const to = name.trim();
      await call("environment.copy", { path, from, to });
      await refresh(path);
      onCopied(to);
    });
  return (
    <Dialog
      title={t("copyTitle", { name: from })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <Button
            look="primary"
            type="submit"
            form={id}
            disabled={problem !== undefined}
          >
            {t("copyConfirm")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (problem === undefined) void copy();
        }}
      >
        <Input
          aria-label={t("copyName")}
          value={name}
          onChange={({ target }) => setName(target.value)}
        />
        {problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
        <p className="text-soft">{t("copyHelp")}</p>
      </form>
    </Dialog>
  );
}

function EnvironmentUrls({
  environment: { name, targets },
  settings,
  save,
}: SectionProps & { environment: EnvironmentSettings }) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const urls = new Map(
    settings.targets.map((target) => [target.name, target.baseUrl]),
  );
  const sites = [...new Set([...urls.keys(), ...Object.keys(targets)])];
  return sites.map((site) => {
    const url = urls.get(site);
    return (
      <Line key={site} label={site}>
        <SavedInput
          aria-label={`${t("websiteUrl", { name: site })} (${name})`}
          className="font-mono"
          value={targets[site] ?? ""}
          placeholder={t("sameAsWebsite", { url })}
          check={url === undefined ? checks.url : checks.optionalUrl}
          onSave={(value) => {
            const path = ["environments", name, "targets", site] as const;
            return value === ""
              ? save({ path: [...path] })
              : save({ path: [...path, "baseUrl"], value });
          }}
        />
      </Line>
    );
  });
}

function EnvironmentDetails({
  path,
  environment,
  settings,
  save,
  onSelect,
}: SectionProps & {
  path: string;
  environment: EnvironmentSettings;
  onSelect(name: string | undefined): void;
}) {
  const { t } = useTranslation("settings");
  const [asking, setAsking] = useState<"remove" | "copy">();
  const { name } = environment;
  const names = settings.environments.map((other) => other.name);
  const next = names.find((other) => other !== name);
  const newDefault: ConfigChange[] =
    settings.defaultEnvironment === name
      ? [{ path: ["defaultEnv"], ...(next ? { value: next } : {}) }]
      : [];
  return (
    <section aria-label={name} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold">{name}</h3>
        {settings.defaultEnvironment === name ? (
          <Chip tone="accent">{t("isDefault")}</Chip>
        ) : (
          <Button
            size="small"
            onClick={() => void save({ path: ["defaultEnv"], value: name })}
          >
            {t("default")}
          </Button>
        )}
        <Button
          size="small"
          aria-label={t("copyEnvironment", { name })}
          onClick={() => setAsking("copy")}
        >
          <Copy size={12} aria-hidden />
          {t("copy")}
        </Button>
        <Button
          size="small"
          look="danger"
          aria-label={t("removeEnvironment", { name })}
          title={t("removeEnvironment", { name })}
          onClick={() => setAsking("remove")}
        >
          <Trash2 size={12} aria-hidden />
        </Button>
      </div>
      <EnvironmentUrls
        environment={environment}
        settings={settings}
        save={save}
      />
      <VariablesTable
        path={path}
        environment={environment}
        secrets={settings.secrets}
        save={save}
      />
      <p className="text-muted text-xs">{t("variablesHelp")}</p>
      {asking === "copy" && (
        <CopyEnvironmentDialog
          path={path}
          from={name}
          taken={names}
          onClose={() => setAsking(undefined)}
          onCopied={onSelect}
        />
      )}
      {asking === "remove" && (
        <RemoveEnvironmentDialog
          name={name}
          onClose={() => setAsking(undefined)}
          onRemove={() => {
            setAsking(undefined);
            onSelect(undefined);
            void save({ path: ["environments", name] }, ...newDefault);
          }}
        />
      )}
    </section>
  );
}

function ListItem({
  isShown,
  onClick,
  children,
}: {
  isShown: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={isShown}
        onClick={onClick}
        className={classNames(
          "flex min-h-7 w-full items-center justify-between gap-2 rounded px-2 text-left",
          isShown ? "bg-accent-soft font-semibold" : "hover:bg-hairline",
        )}
      >
        {children}
      </button>
    </li>
  );
}

const everywhere = Symbol("everywhere");

function useShown(
  path: string,
  { environments, defaultEnvironment }: ProjectSettings,
  askedSecret: string | undefined,
) {
  const { saved } = useAppState();
  const [selected, select] = useState<string | typeof everywhere | undefined>(
    askedSecret === undefined ? undefined : everywhere,
  );
  const find = (wanted: unknown) =>
    environments.find(({ name }) => name === wanted);
  const shown =
    selected === everywhere
      ? undefined
      : (find(selected) ??
        find(saved.environments[path]) ??
        find(defaultEnvironment) ??
        environments[0]);
  return { shown, select };
}

export function EnvironmentsCard({
  path,
  settings,
  save,
  askedSecret,
}: SectionProps & { path: string; askedSecret: string | undefined }) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const { environments, defaultEnvironment, secrets } = settings;
  const { shown, select } = useShown(path, settings, askedSecret);
  const names = environments.map(({ name }) => name);
  const add = async (name: string) => {
    const added = await save({ path: ["environments", name], value: {} });
    if (added) select(name);
    return added;
  };
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("environments")}</h2>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-2.5">
          <ul
            aria-label={t("environments")}
            className="flex max-h-[360px] flex-col gap-0.5 overflow-y-auto"
          >
            {environments.map(({ name }) => (
              <ListItem
                key={name}
                isShown={shown?.name === name}
                onClick={() => select(name)}
              >
                <span className="truncate">{name}</span>
                {defaultEnvironment === name && (
                  <Chip tone="accent">{t("isDefault")}</Chip>
                )}
              </ListItem>
            ))}
            <ListItem isShown={!shown} onClick={() => select(everywhere)}>
              {t("everyEnvironment")}
            </ListItem>
          </ul>
          {environments.length === 0 && (
            <p className="text-muted">{t("noEnvironments")}</p>
          )}
          <NewEntry
            nameLabel={t("environmentName")}
            addLabel={t("add")}
            checkName={(name) => checks.newName(name, names)}
            onAdd={add}
          />
        </div>
        <div className="min-w-0 flex-[4_1_460px]">
          {shown ? (
            <EnvironmentDetails
              key={shown.name}
              path={path}
              environment={shown}
              settings={settings}
              save={save}
              onSelect={select}
            />
          ) : (
            <SharedSecrets path={path} secrets={secrets} asked={askedSecret} />
          )}
        </div>
      </div>
    </Card>
  );
}
