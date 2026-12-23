import type { Locator } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { StepText } from "../tests/step-text.js";
import { TextField } from "./fields.js";
import {
  commonRoles,
  isCommonRole,
  type LocatorWay,
  locatorWays,
  nameOf,
  wayOf,
  withExact,
  withName,
  withRole,
  withWay,
} from "./locator-ways.js";

export function LocatorFields({
  locator,
  withoutText = false,
  onChange,
}: {
  locator: Locator;
  withoutText?: boolean;
  onChange(locator: Locator): void;
}) {
  const { t } = useTranslation("editor");
  const way = wayOf(locator);
  const ways = locatorWays.filter((item) => item !== "text" || !withoutText);
  const role = "role" in locator ? locator.role : undefined;
  const name = nameOf(locator);
  const spares = locator.fallback ?? [];
  const roles: string[] = [...commonRoles];
  if (role !== undefined && !roles.includes(role)) roles.push(role);
  const isRoleOnly = role !== undefined && !("name" in locator);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5 rounded border border-line p-2.5">
      <legend className="px-1 text-soft">{t("element")}</legend>
      <div className="flex flex-wrap gap-2">
        <Select<LocatorWay>
          label={t("findBy")}
          value={way}
          options={ways.map((value) => ({ value, label: t(`way.${value}`) }))}
          onChange={(next) => onChange(withWay(locator, next))}
          className="min-w-[130px] flex-1"
        />
        {role !== undefined && (
          <Select
            label={t("role")}
            value={role}
            options={roles.map((value) => ({
              value,
              label: isCommonRole(value) ? t(`roles.${value}`) : value,
            }))}
            onChange={(next) => onChange(withRole(locator, next))}
            className="min-w-[130px] flex-1"
          />
        )}
      </div>
      <TextField
        label={t(`wayValue.${way}`)}
        value={name}
        required={!isRoleOnly}
        onChange={(text) => onChange(withName(locator, text))}
      />
      {way !== "testId" && way !== "css" && (
        <Tick
          label={t("exact")}
          checked={"exact" in locator && locator.exact === true}
          onChange={(exact) => onChange(withExact(locator, exact))}
        />
      )}
      {spares.length > 0 && (
        <div className="flex flex-col gap-1 text-muted text-xs">
          {t("spares")}
          <ol className="list-inside list-decimal">
            {spares.map((spare) => (
              <li key={JSON.stringify(spare)}>
                <StepText step={{ hover: spare }} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </fieldset>
  );
}
