import type { ConfigChange, McpSettings } from "@probevia/protocol";
import { CopyButton } from "@probevia/reporter/ui";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { usePlatform } from "../../app/platform.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { Tick } from "../../components/ui/tick.js";
import { useChecks } from "../projects/checks.js";

const temporaryPlace = /\/AppTranslocation\/|\/Volumes\/Probevia/;

type Save = (...changes: ConfigChange[]) => Promise<boolean>;

function NewDomain({
  taken,
  saving,
  onAdd,
  onClose,
}: {
  taken: readonly string[];
  saving: boolean;
  onAdd(domain: string): Promise<boolean>;
  onClose(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const checks = useChecks();
  const [domain, setDomain] = useState("");
  const [tried, setTried] = useState(false);
  const problem = checks.newDomain(domain.trim(), taken);
  const add = async () => {
    setTried(true);
    if (problem === undefined && (await onAdd(domain.trim()))) onClose();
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
          autoFocus
          aria-label={t("mcp.domain")}
          placeholder={t("mcp.domainHint")}
          className="font-mono"
          value={domain}
          aria-invalid={tried && problem !== undefined}
          onChange={({ target }) => setDomain(target.value)}
          onKeyDown={({ key }) => key === "Escape" && onClose()}
        />
        <Button type="submit" look="primary" disabled={saving}>
          {t("mcp.add")}
        </Button>
        <Button onClick={onClose}>{t("common:cancel")}</Button>
      </div>
      {tried && problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </form>
  );
}

function Allowlist({
  allowlist,
  save,
}: {
  allowlist: readonly string[];
  save: Save;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const change = async (value: string[]) => {
    setSaving(true);
    const saved = await save({ path: ["mcp", "allowlist"], value });
    setSaving(false);
    return saved;
  };
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-soft">{t("mcp.allowlist")}</h3>
      {allowlist.length === 0 && (
        <p className="text-muted text-xs">{t("mcp.noDomains")}</p>
      )}
      {allowlist.length > 0 && (
        <ul
          aria-label={t("mcp.allowlist")}
          className="flex flex-wrap items-center gap-1.5"
        >
          {allowlist.map((domain) => (
            <li key={domain} className="flex max-w-full">
              <Chip>
                <span className="select-text font-mono text-xs leading-6">
                  {domain}
                </span>
                <button
                  type="button"
                  aria-label={t("common:removeItem", { name: domain })}
                  disabled={saving}
                  className="flex size-6 items-center justify-center disabled:opacity-45"
                  onClick={() =>
                    void change(allowlist.filter((other) => other !== domain))
                  }
                >
                  <X size={12} aria-hidden />
                </button>
              </Chip>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <NewDomain
          taken={allowlist}
          saving={saving}
          onAdd={(domain) => change([...allowlist, domain])}
          onClose={() => setAdding(false)}
        />
      ) : (
        <Button
          size="small"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          <Plus size={12} aria-hidden />
          {t("mcp.add")}
        </Button>
      )}
    </div>
  );
}

function LogLink({ path }: { path: string }) {
  const { t } = useTranslation("settings");
  const call = useCall();
  const attempt = useAttempt();
  const platform = usePlatform();
  const [isMissing, setMissing] = useState(false);
  const open = () =>
    attempt(async () => {
      const { file } = await call("mcp.latestLog", { path });
      setMissing(file === null);
      if (file !== null) await platform.showInFolder(file);
    });
  return (
    <div className="flex flex-col gap-1">
      <LinkButton className="self-start" onClick={() => void open()}>
        {t("mcp.openLog")}
      </LinkButton>
      {isMissing && (
        <p role="status" className="text-muted text-xs">
          {t("mcp.noLog")}
        </p>
      )}
    </div>
  );
}

export function McpCard({
  path,
  mcp,
  save,
}: {
  path: string;
  mcp: McpSettings;
  save: Save;
}) {
  const { t } = useTranslation("settings");
  const { enabled, allowlist, setupText } = mcp;
  return (
    <Card aria-label={t("mcp.title")} className="flex flex-col gap-3 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("mcp.title")}</h2>
        <Tick
          label={t("mcp.on")}
          checked={enabled}
          onChange={(value) => void save({ path: ["mcp", "enabled"], value })}
        />
      </div>
      <p className="text-soft">{t(enabled ? "mcp.help" : "mcp.offHelp")}</p>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-soft">{t("mcp.setup")}</h3>
        {temporaryPlace.test(setupText) ? (
          <p>{t("mcp.moveFirst")}</p>
        ) : (
          <>
            <pre className="select-text whitespace-pre-wrap rounded bg-console p-3 font-mono text-console-ink text-xs [overflow-wrap:anywhere]">
              {setupText}
            </pre>
            <div>
              <CopyButton label={t("mcp.copy")} text={setupText} />
            </div>
            <p className="text-muted text-xs">{t("mcp.setupHelp")}</p>
          </>
        )}
      </div>
      <Allowlist allowlist={allowlist} save={save} />
      <LogLink path={path} />
    </Card>
  );
}
