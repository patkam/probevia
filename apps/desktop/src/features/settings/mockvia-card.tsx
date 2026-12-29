import { textOf } from "@probevia/messages";
import type { ConfigChange, MockviaStatus } from "@probevia/protocol";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { useLanguage } from "../../app/language.js";
import { needsToken } from "../../app/mockvia-tokens.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card, Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { SavedInput } from "../../components/ui/input.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { useChecks } from "../projects/checks.js";
import { MockviaToken } from "./mockvia-token.js";
import { Line, NewEntry, type SectionProps } from "./parts.js";

const defaultUrl = "http://127.0.0.1:4100";
const wholeProject = "";

function Patterns({
  patterns,
  filling,
  onChange,
  onFill,
}: {
  patterns: readonly string[];
  filling: string | undefined;
  onChange(patterns: string[]): Promise<boolean>;
  onFill(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const checks = useChecks();
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-soft">{t("mockvia.patterns")}</h3>
      {patterns.length === 0 ? (
        <p className="text-muted text-xs">{t("mockvia.noPatterns")}</p>
      ) : (
        <ul
          aria-label={t("mockvia.patterns")}
          className="flex flex-wrap items-center gap-1.5"
        >
          {patterns.map((pattern) => (
            <li key={pattern} className="flex max-w-full">
              <Chip>
                <span className="select-text font-mono text-xs leading-6 [overflow-wrap:anywhere]">
                  {pattern}
                </span>
                <button
                  type="button"
                  aria-label={t("common:removeItem", { name: pattern })}
                  className="flex size-6 items-center justify-center"
                  onClick={() =>
                    void onChange(patterns.filter((other) => other !== pattern))
                  }
                >
                  <X size={12} aria-hidden />
                </button>
              </Chip>
            </li>
          ))}
        </ul>
      )}
      <NewEntry
        nameLabel={t("mockvia.pattern")}
        nameHint={t("mockvia.patternHint")}
        addLabel={t("mockvia.add")}
        checkName={(pattern) => checks.newPattern(pattern, patterns)}
        onAdd={(pattern) => onChange([...patterns, pattern])}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="small" onClick={onFill}>
          {t("mockvia.fill")}
        </Button>
        {filling !== undefined && (
          <span role="status" className="text-muted text-xs">
            {filling}
          </span>
        )}
      </div>
    </div>
  );
}

function Connection({ status }: { status: MockviaStatus }) {
  const { t } = useTranslation("settings");
  const language = useLanguage();
  if (status.state === "off") return null;
  return status.state === "ready" ? (
    <Notice tone="passed" title={t("mockvia.connected")}>
      {t("mockvia.connectedTo", {
        name: status.project,
        count: status.mocks.length,
      })}
    </Notice>
  ) : (
    <Notice tone="failed" title={t("mockvia.notConnected")}>
      {textOf(status.problem, language)}
    </Notice>
  );
}

export function MockviaCard({
  path,
  settings,
  save,
}: SectionProps & { path: string }) {
  const { t } = useTranslation("settings");
  const id = useId();
  const checks = useChecks();
  const call = useCall();
  const attempt = useAttempt();
  const [place, setPlace] = useState(wholeProject);
  const [status, setStatus] = useState<MockviaStatus>();
  const [filling, setFilling] = useState<string>();
  const environment = settings.environments.find(({ name }) => name === place);
  const own = environment?.mockvia ?? {};
  const used = { ...settings.mockvia, ...own };
  const { url = defaultUrl, intercept = [], strict = false } = used;
  const isOn = Object.keys(used).length > 0 && used.enabled !== false;
  const at = environment
    ? (["environments", environment.name, "mockvia"] as const)
    : (["mockvia"] as const);
  const change = (name: string, value: ConfigChange["value"]) => {
    setStatus(undefined);
    setFilling(undefined);
    return save({
      path: [...at, name],
      ...(value === undefined ? {} : { value }),
    });
  };
  const ask = async () => {
    const found = await call("mockvia.status", {
      path,
      ...(environment ? { environment: environment.name } : {}),
    });
    setStatus(found);
    return found;
  };
  const fill = () =>
    attempt(async () => {
      const found = await ask();
      if (found.state !== "ready") return;
      const added = found.patterns.filter((item) => !intercept.includes(item));
      setFilling(added.length === 0 ? t("mockvia.nothingToFill") : undefined);
      if (added.length > 0) {
        await save({
          path: [...at, "intercept"],
          value: [...intercept, ...added],
        });
      }
    });
  return (
    <Card aria-label={t("mockvia.title")} className="flex flex-col gap-3 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("mockvia.title")}</h2>
        <Tick
          label={t("mockvia.on")}
          checked={isOn}
          onChange={(value) => void change("enabled", value)}
        />
      </div>
      <p className="text-soft">{t("mockvia.help")}</p>
      {settings.environments.length > 0 && (
        <Line label={t("mockvia.place")}>
          <Select
            label={t("mockvia.place")}
            value={place}
            options={[
              { value: wholeProject, label: t("mockvia.everywhere") },
              ...settings.environments.map(({ name }) => ({
                value: name,
                label: name,
              })),
            ]}
            onChange={(next) => {
              setPlace(next);
              setStatus(undefined);
              setFilling(undefined);
            }}
            className="w-[200px]"
          />
        </Line>
      )}
      {environment &&
        (Object.keys(own).length > 0 ? (
          <LinkButton
            className="self-start"
            onClick={() => void save({ path: [...at] })}
          >
            {t("mockvia.reset")}
          </LinkButton>
        ) : (
          <p className="text-muted text-xs">{t("mockvia.ownHelp")}</p>
        ))}
      {isOn && (
        <>
          <Line label={t("mockvia.url")} htmlFor={`${id}-url`}>
            <SavedInput
              id={`${id}-url`}
              className="font-mono"
              value={url}
              check={checks.url}
              onSave={(value) => change("url", value)}
            />
          </Line>
          {needsToken(url) && (
            <MockviaToken
              key={url}
              url={url}
              onChanged={() => setStatus(undefined)}
            />
          )}
          <Patterns
            patterns={intercept}
            filling={filling}
            onChange={(value) => change("intercept", value)}
            onFill={() => void fill()}
          />
          <div className="flex flex-col gap-1">
            <Tick
              label={t("mockvia.strict")}
              checked={strict}
              onChange={(value) => void change("strict", value)}
            />
            <span className="text-muted text-xs">
              {t("mockvia.strictHelp")}
            </span>
          </div>
          <Button className="self-start" onClick={() => void attempt(ask)}>
            {t("mockvia.test")}
          </Button>
          {status && <Connection status={status} />}
        </>
      )}
    </Card>
  );
}
