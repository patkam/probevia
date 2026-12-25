import {
  allowedDomain,
  configSchema,
  durationSchema,
  interceptPattern,
  settingsSchema,
  variableNameSchema,
} from "@probevia/schema";
import { useTranslation } from "react-i18next";

type Check = (value: string) => string | undefined;

function isWebAddress(value: string): boolean {
  return (
    URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol)
  );
}

export function useChecks() {
  const { t } = useTranslation(["projects", "settings"]);
  const { name } = configSchema.shape;
  const { retries } = settingsSchema.shape;
  const required: Check = (value) =>
    name.safeParse(value.trim()).success ? undefined : t("required");
  const url: Check = (value) =>
    required(value) ??
    (value.includes("${") || isWebAddress(value.trim())
      ? undefined
      : t("notUrl"));
  return {
    required,
    url,
    optionalUrl: ((value) =>
      value.trim() === "" ? undefined : url(value)) as Check,
    newName: (value: string, taken: readonly string[]) =>
      required(value) ??
      (taken.includes(value.trim()) ? t("nameTaken") : undefined),
    newDomain: (value: string, taken: readonly string[]) =>
      allowedDomain.test(value)
        ? taken.includes(value)
          ? t("settings:domainTaken")
          : undefined
        : t("settings:badDomain"),
    newPattern: (value: string, taken: readonly string[]) =>
      interceptPattern.test(value.trim())
        ? taken.includes(value.trim())
          ? t("nameTaken")
          : undefined
        : t("settings:mockvia.badPattern"),
    timeout: ((value) =>
      durationSchema.safeParse(value).success
        ? undefined
        : t("settings:badTimeout")) as Check,
    retries: ((value) =>
      value !== "" && retries.safeParse(Number(value)).success
        ? undefined
        : t("settings:badRetries")) as Check,
    variableName: (value: string, taken: readonly string[]) =>
      variableNameSchema.safeParse(value.trim()).success
        ? taken.includes(value.trim())
          ? t("nameTaken")
          : undefined
        : t("settings:badVariable"),
  };
}
