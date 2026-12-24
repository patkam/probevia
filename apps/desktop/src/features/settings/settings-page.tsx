import type {
  ConfigChange,
  EnvironmentSettings,
  ProjectSettings,
  SecretState,
} from "@probevia/protocol";
import type { Scalar } from "@probevia/schema";
import { Plus, X } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input, SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { useChecks } from "../projects/checks.js";
import { BrowserSelect } from "./browser-select.js";
import { BrowsersCard } from "./browsers-card.js";
import { LanguageCard } from "./language-card.js";
import { McpCard } from "./mcp-card.js";
import { SecretDialog } from "./secret-dialog.js";

type Save = (...changes: ConfigChange[]) => Promise<boolean>;

interface SectionProps {
  settings: ProjectSettings;
  save: Save;
}

function Line({
  label,
  htmlFor,
  help,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] items-start gap-3">
      <label
        htmlFor={htmlFor}
        className="min-w-0 pt-1 text-soft [overflow-wrap:anywhere]"
      >
        {label}
      </label>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-start gap-1.5">{children}</div>
        {help && <span className="text-muted text-xs">{help}</span>}
      </div>
    </div>
  );
}

function RemoveButton({ name, onClick }: { name: string; onClick(): void }) {
  const { t } = useTranslation();
  return (
    <Button
      look="quiet"
      aria-label={t("removeItem", { name })}
      onClick={onClick}
    >
      <X size={14} aria-hidden />
    </Button>
  );
}

function NewEntry({
  nameLabel,
  valueLabel,
  valueHint,
  addLabel,
  checkName,
  checkValue,
  onAdd,
}: {
  nameLabel: string;
  valueLabel?: string;
  valueHint?: string;
  addLabel: string;
  checkName(name: string): string | undefined;
  checkValue?(value: string): string | undefined;
  onAdd(name: string, value: string): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [tried, setTried] = useState(false);
  const problem = checkName(name) ?? checkValue?.(value);
  const add = async () => {
    setTried(problem !== undefined);
    if (problem !== undefined) return;
    if (!(await onAdd(name.trim(), value.trim()))) return;
    setName("");
    setValue("");
  };
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={nameLabel}
          placeholder={valueLabel ? t("name") : nameLabel}
          value={name}
          onChange={({ target }) => setName(target.value)}
          className={valueLabel && "max-w-[144px]"}
        />
        {valueLabel && (
          <Input
            aria-label={valueLabel}
            placeholder={valueHint ?? t("value")}
            value={value}
            onChange={({ target }) => setValue(target.value)}
          />
        )}
        <Button type="submit">
          <Plus size={14} aria-hidden />
          {addLabel}
        </Button>
      </div>
      {tried && problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </form>
  );
}

function RunningSection({ settings, save }: SectionProps) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const id = useId();
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("running")}</h2>
      <Line label={t("browser")} help={t("browserHelp")}>
        <BrowserSelect
          label={t("browser")}
          value={settings.browser}
          defaultBrowser={settings.defaultBrowser}
          onChange={(value) =>
            void save({
              path: ["settings", "browser"],
              ...(value === undefined ? {} : { value }),
            })
          }
        />
      </Line>
      <Line
        label={t("timeout")}
        htmlFor={`${id}-timeout`}
        help={t("timeoutHelp")}
      >
        <SavedInput
          id={`${id}-timeout`}
          className="max-w-[200px]"
          value={settings.timeout}
          check={checks.timeout}
          onSave={(value) => save({ path: ["settings", "timeout"], value })}
        />
      </Line>
      <Line
        label={t("retries")}
        htmlFor={`${id}-retries`}
        help={t("retriesHelp")}
      >
        <SavedInput
          id={`${id}-retries`}
          className="max-w-[200px]"
          inputMode="numeric"
          value={String(settings.retries)}
          check={checks.retries}
          onSave={(value) =>
            save({ path: ["settings", "retries"], value: Number(value) })
          }
        />
      </Line>
    </Card>
  );
}

function CaptureRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <span aria-hidden className="text-soft">
        {label}
      </span>
      {children}
    </div>
  );
}

const screenshotModes = ["off", "every-step", "on-failure"] as const;
const videoModes = ["off", "always", "on-failure"] as const;
const resolutions = ["window", "1280x720", "1920x1080"] as const;
const frameRates = ["10", "15", "30"] as const;

function withCurrent(options: readonly string[], current: string): string[] {
  return options.includes(current) ? [...options] : [current, ...options];
}

function CaptureSection({ settings, save }: SectionProps) {
  const { t } = useTranslation("settings");
  const { capture, network, resultsDir } = settings;
  const change = (name: keyof typeof capture, value: ConfigChange["value"]) =>
    void save({ path: ["settings", "capture", name], value });
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("capture")}</h2>
      <CaptureRow label={t("screenshots")}>
        <Segmented
          label={t("screenshots")}
          value={capture.screenshots}
          options={screenshotModes.map((value) => ({
            value,
            label: t(`screenshotMode.${value}`),
          }))}
          onChange={(value) => change("screenshots", value)}
        />
      </CaptureRow>
      <CaptureRow label={t("video")}>
        <Segmented
          label={t("video")}
          value={capture.video}
          options={videoModes.map((value) => ({
            value,
            label: t(`videoMode.${value}`),
          }))}
          onChange={(value) => change("video", value)}
        />
      </CaptureRow>
      <CaptureRow label={t("resolution")}>
        <Select
          label={t("resolution")}
          value={capture.resolution}
          options={withCurrent(resolutions, capture.resolution).map(
            (value) => ({
              value,
              label:
                value === "window"
                  ? t("windowSize")
                  : value.replace("x", " × "),
            }),
          )}
          onChange={(value) => change("resolution", value)}
          className="w-[200px]"
        />
      </CaptureRow>
      <CaptureRow label={t("frameRate")}>
        <Select
          label={t("frameRate")}
          value={String(capture.frameRate)}
          options={withCurrent(frameRates, String(capture.frameRate)).map(
            (value) => ({ value, label: t("fps", { value }) }),
          )}
          onChange={(value) => change("frameRate", Number(value))}
          className="w-[200px]"
        />
      </CaptureRow>
      <Tick
        label={t("fullPage")}
        checked={capture.fullPage}
        onChange={(value) => change("fullPage", value)}
      />
      <Tick
        label={t("network")}
        checked={network}
        onChange={(value) =>
          void save({ path: ["settings", "network"], value })
        }
      />
      <p className="text-muted text-xs">
        {t("captureHelp", { folder: resultsDir })}
      </p>
    </Card>
  );
}

function WebsitesSection({ settings, save }: SectionProps) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const id = useId();
  const { targets } = settings;
  const names = targets.map(({ name }) => name);
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <div>
        <h2 className="font-semibold">{t("websites")}</h2>
        <p className="text-muted text-xs">{t("websitesHelp")}</p>
      </div>
      {targets.map(({ name, baseUrl }) => (
        <Line key={name} label={name} htmlFor={`${id}-${name}`}>
          <SavedInput
            id={`${id}-${name}`}
            aria-label={t("websiteUrl", { name })}
            className="font-mono"
            value={baseUrl}
            check={checks.url}
            onSave={(value) =>
              save({ path: ["targets", name, "baseUrl"], value })
            }
          />
          <RemoveButton
            name={name}
            onClick={() => void save({ path: ["targets", name] })}
          />
        </Line>
      ))}
      <NewEntry
        nameLabel={t("websiteName")}
        valueLabel={t("websiteUrl", { name: "" }).trim()}
        valueHint="https://shop.example.com"
        addLabel={t("addWebsite")}
        checkName={(name) => checks.newName(name, names)}
        checkValue={checks.url}
        onAdd={(name, value) =>
          save({ path: ["targets", name, "baseUrl"], value })
        }
      />
    </Card>
  );
}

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

function EnvironmentCard({
  environment,
  settings,
  save,
}: SectionProps & { environment: EnvironmentSettings }) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const [removing, setRemoving] = useState(false);
  const { name, targets, variables } = environment;
  const isDefault = settings.defaultEnvironment === name;
  const next = settings.environments.find((other) => other.name !== name);
  const newDefault: ConfigChange[] = isDefault
    ? [{ path: ["defaultEnv"], ...(next ? { value: next.name } : {}) }]
    : [];
  const sites = [
    ...new Set([
      ...settings.targets.map((target) => target.name),
      ...Object.keys(targets),
    ]),
  ];
  const urlOf = (site: string) =>
    settings.targets.find((target) => target.name === site)?.baseUrl;
  return (
    <section
      aria-label={name}
      className="flex flex-col gap-2.5 rounded border border-line p-3"
    >
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold">{name}</h3>
        {isDefault ? (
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
          look="danger"
          aria-label={t("removeEnvironment", { name })}
          onClick={() => setRemoving(true)}
        >
          <X size={14} aria-hidden />
        </Button>
      </div>
      {sites.map((site) => (
        <Line key={site} label={site}>
          <SavedInput
            aria-label={`${t("websiteUrl", { name: site })} (${name})`}
            className="font-mono"
            value={targets[site] ?? ""}
            placeholder={t("sameAsWebsite", { url: urlOf(site) })}
            check={urlOf(site) === undefined ? checks.url : checks.optionalUrl}
            onSave={(value) => {
              const path = ["environments", name, "targets", site] as const;
              return value === ""
                ? save({ path: [...path] })
                : save({ path: [...path, "baseUrl"], value });
            }}
          />
        </Line>
      ))}
      <div>
        <h4 className="text-soft">{t("variables")}</h4>
        <p className="text-muted text-xs">{t("variablesHelp")}</p>
      </div>
      {Object.entries(variables).map(([variable, value]) => {
        const path = ["environments", name, "variables", variable] as const;
        return (
          <Line key={variable} label={variable}>
            <SavedInput
              aria-label={t("valueOf", { name: variable, environment: name })}
              value={String(value)}
              onSave={(text) =>
                save({ path: [...path], value: sameKind(text, value) })
              }
            />
            <RemoveButton
              name={variable}
              onClick={() => void save({ path: [...path] })}
            />
          </Line>
        );
      })}
      <NewEntry
        nameLabel={t("variableName", { environment: name })}
        valueLabel={t("variableValue", { environment: name })}
        addLabel={t("addVariable")}
        checkName={(text) => checks.variableName(text, Object.keys(variables))}
        onAdd={(variable, value) =>
          save({ path: ["environments", name, "variables", variable], value })
        }
      />
      {removing && (
        <RemoveEnvironmentDialog
          name={name}
          onClose={() => setRemoving(false)}
          onRemove={() => {
            setRemoving(false);
            void save({ path: ["environments", name] }, ...newDefault);
          }}
        />
      )}
    </section>
  );
}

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

function EnvironmentsSection({ settings, save }: SectionProps) {
  const { t } = useTranslation("settings");
  const checks = useChecks();
  const { environments } = settings;
  const names = environments.map(({ name }) => name);
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <h2 className="font-semibold">{t("environments")}</h2>
      {environments.length === 0 && (
        <p className="text-muted">{t("noEnvironments")}</p>
      )}
      {environments.map((environment) => (
        <EnvironmentCard
          key={environment.name}
          environment={environment}
          settings={settings}
          save={save}
        />
      ))}
      <NewEntry
        nameLabel={t("environmentName")}
        addLabel={t("addEnvironment")}
        checkName={(name) => checks.newName(name, names)}
        onAdd={(name) => save({ path: ["environments", name], value: {} })}
      />
    </Card>
  );
}

function SecretRow({
  name,
  missingIn,
  onSet,
}: SecretState & { onSet(): void }) {
  const { t } = useTranslation("settings");
  const places = missingIn.filter(Boolean);
  const text =
    missingIn.length === 0
      ? t("secretSet")
      : places.length === 0
        ? t("secretMissing")
        : t("secretMissingIn", { environments: places.join(", ") });
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="min-w-0 select-text font-mono [overflow-wrap:anywhere]">
        {name}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <Chip tone={missingIn.length === 0 ? "passed" : "failed"}>{text}</Chip>
        <Button
          size="small"
          aria-label={t("setSecret", { name })}
          onClick={onSet}
        >
          {t(missingIn.length === 0 ? "changeValue" : "enterValue")}
        </Button>
      </span>
    </li>
  );
}

function SecretsSection({
  path,
  secrets,
  asked,
}: {
  path: string;
  secrets: readonly SecretState[];
  asked: string | undefined;
}) {
  const { t } = useTranslation("settings");
  const [editing, setEditing] = useState(asked);
  return (
    <Card className="flex flex-col gap-2.5 p-3.5">
      <h2 className="font-semibold">{t("secrets")}</h2>
      <p className="text-soft">{t("secretsHelp")}</p>
      {secrets.length === 0 ? (
        <p className="text-muted">{t("noSecrets")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {secrets.map((secret) => (
            <SecretRow
              key={secret.name}
              {...secret}
              onSet={() => setEditing(secret.name)}
            />
          ))}
        </ul>
      )}
      {editing !== undefined && (
        <SecretDialog
          path={path}
          name={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Card>
  );
}

function ProjectSections({
  path,
  secret,
}: {
  path: string;
  secret: string | undefined;
}) {
  const { t } = useTranslation("settings");
  const call = useCall();
  const attempt = useAttempt();
  const refresh = useRefreshProject();
  const { data, error } = useProjectQuery("project.settings", { path });
  const save: Save = (...changes) =>
    attempt(async () => {
      await call("project.update", { path, changes });
      await refresh(path);
    });
  if (error) return <FailureText error={error} />;
  if (!data) return null;
  return (
    <>
      <p className="text-muted text-xs">{t("file")}</p>
      <div className="flex flex-wrap items-start gap-3.5">
        <div className="flex min-w-0 flex-[1_1_400px] flex-col gap-3.5">
          <LanguageCard />
          <WebsitesSection settings={data} save={save} />
          <CaptureSection settings={data} save={save} />
          <RunningSection settings={data} save={save} />
          <BrowsersCard />
          <SecretsSection path={path} secrets={data.secrets} asked={secret} />
        </div>
        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-3.5">
          <EnvironmentsSection settings={data} save={save} />
          <McpCard path={path} mcp={data.mcp} save={save} />
        </div>
      </div>
    </>
  );
}

export function SettingsPage({
  path,
  secret,
}: {
  path?: string;
  secret?: string | undefined;
}) {
  const { t } = useTranslation("settings");
  return (
    <>
      <PageHeader title={t("title")} above={path} />
      {path === undefined ? (
        <>
          <LanguageCard />
          <BrowsersCard />
        </>
      ) : (
        <ProjectSections path={path} secret={secret} />
      )}
    </>
  );
}
