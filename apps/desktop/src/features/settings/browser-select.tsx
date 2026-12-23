import { type Browser, browserSchema } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { Select } from "../../components/ui/select.js";

export function BrowserSelect({
  label,
  value,
  defaultBrowser,
  onChange,
}: {
  label: string;
  value: Browser | undefined;
  defaultBrowser?: Browser | undefined;
  onChange(value: Browser | undefined): void;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const automatic = defaultBrowser
    ? t("automaticNow", { browser: t(`common:browser.${defaultBrowser}`) })
    : t("automatic");
  return (
    <Select<Browser | "auto">
      label={label}
      value={value ?? "auto"}
      options={[
        { value: "auto", label: automatic },
        ...browserSchema.options.map((browser) => ({
          value: browser,
          label: t(`common:browser.${browser}`),
        })),
      ]}
      onChange={(next) => onChange(next === "auto" ? undefined : next)}
      className="w-[260px]"
    />
  );
}
