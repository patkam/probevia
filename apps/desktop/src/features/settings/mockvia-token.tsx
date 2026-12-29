import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { serverOf, useMockviaToken } from "../../app/mockvia-tokens.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Chip } from "../../components/ui/chip.js";
import { Input } from "../../components/ui/input.js";
import { Line } from "./parts.js";

export function MockviaToken({
  url,
  onChanged,
}: {
  url: string;
  onChanged(): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const id = useId();
  const call = useCall();
  const attempt = useAttempt();
  const platform = usePlatform();
  const { data: saved, error, refetch } = useMockviaToken(url);
  const [value, setValue] = useState("");
  const server = serverOf(url);
  const change = (token: string | null) =>
    attempt(async () => {
      if (token === null) await platform.deleteMockviaToken(server);
      else await platform.saveMockviaToken(server, token);
      await call("mockvia.useToken", { url: server, token });
      await refetch();
      setValue("");
      onChanged();
    });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() !== "") void change(value.trim());
      }}
    >
      <Line
        label={t("mockvia.token")}
        htmlFor={id}
        help={t("mockvia.tokenHelp")}
      >
        <Input
          id={id}
          type="password"
          value={value}
          placeholder={saved ? t("mockvia.tokenKept") : undefined}
          onChange={({ target }) => setValue(target.value)}
        />
        <Button type="submit" disabled={value.trim() === ""}>
          {t("common:save")}
        </Button>
        {saved && (
          <Button onClick={() => void change(null)}>
            {t("mockvia.removeToken")}
          </Button>
        )}
      </Line>
      {saved && <Chip tone="passed">{t("mockvia.tokenSaved")}</Chip>}
      {error && (
        <Notice tone="failed" title={t("mockvia.tokenUnread")}>
          {t("mockvia.tokenUnreadHelp")}
        </Notice>
      )}
    </form>
  );
}
