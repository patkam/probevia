import type { SecretState } from "@probevia/protocol";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { Chip } from "../../components/ui/chip.js";
import { SecretDialog } from "./secret-dialog.js";

function SecretRow({
  name,
  missingIn,
  onSet,
}: Pick<SecretState, "name" | "missingIn"> & { onSet(): void }) {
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

export function SharedSecrets({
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
  const shared = secrets.filter(({ usedIn, ownIn }) =>
    usedIn.some((name) => !ownIn.includes(name)),
  );
  return (
    <section
      aria-label={t("everyEnvironment")}
      className="flex min-w-0 flex-col gap-2.5"
    >
      <h3 className="font-semibold">{t("everyEnvironment")}</h3>
      <p className="text-soft">{t("secretsHelp")}</p>
      {shared.length === 0 ? (
        <p className="text-muted">{t("noSecrets")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {shared.map((secret) => (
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
    </section>
  );
}
