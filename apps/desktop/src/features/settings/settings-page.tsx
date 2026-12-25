import type { ConfigChange } from "@probevia/protocol";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import {
  useCall,
  useProjectQuery,
  useRefreshProject,
} from "../../app/engine.js";
import { FailureText, useAttempt } from "../../app/failures.js";
import { Card } from "../../components/ui/card.js";
import { SavedInput } from "../../components/ui/input.js";
import { PageHeader } from "../../components/ui/page-header.js";
import { Segmented } from "../../components/ui/segmented.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { useChecks } from "../projects/checks.js";
import { BrowserSelect } from "./browser-select.js";
import { BrowsersCard } from "./browsers-card.js";
import { EnvironmentsCard } from "./environments-card.js";
import { LanguageCard } from "./language-card.js";
import { McpCard } from "./mcp-card.js";
import { MockviaCard } from "./mockvia-card.js";
import {
  Line,
  NewEntry,
  RemoveButton,
  type Save,
  type SectionProps,
} from "./parts.js";
import { UpdatesCard } from "./updates-card.js";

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
      <EnvironmentsCard
        path={path}
        settings={data}
        save={save}
        askedSecret={secret}
      />
      <div className="flex flex-wrap items-start gap-3.5">
        <div className="flex min-w-0 flex-[1_1_400px] flex-col gap-3.5">
          <LanguageCard />
          <UpdatesCard />
          <WebsitesSection settings={data} save={save} />
          <CaptureSection settings={data} save={save} />
          <RunningSection settings={data} save={save} />
        </div>
        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-3.5">
          <BrowsersCard />
          <MockviaCard path={path} settings={data} save={save} />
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
          <UpdatesCard />
          <BrowsersCard />
        </>
      ) : (
        <ProjectSections path={path} secret={secret} />
      )}
    </>
  );
}
