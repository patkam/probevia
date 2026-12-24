import type { Locator } from "@probevia/schema";
import { useTranslation } from "react-i18next";
import { ChoiceField, NumberField, TextField } from "./fields.js";
import { LocatorFields } from "./locator-fields.js";
import {
  type Checks,
  type ExpectAction,
  joinCheck,
  splitCheck,
} from "./step-kinds.js";

export type TextMatcher = NonNullable<Checks["text"]>;
type CountMatcher = NonNullable<Checks["count"]>;
type UrlMatcher = Extract<ExpectAction, { url: unknown }>["url"];

export const textWays = ["equals", "contains"] as const;
const urlWays = ["equals", "contains", "matches"] as const;

function readMatcher(matcher: UrlMatcher): {
  way: (typeof urlWays)[number];
  text: string;
} {
  if (typeof matcher === "string") return { way: "equals", text: matcher };
  if ("equals" in matcher) return { way: "equals", text: matcher.equals };
  return "contains" in matcher
    ? { way: "contains", text: matcher.contains }
    : { way: "matches", text: matcher.matches };
}

export function MatcherFields({
  label,
  matcher,
  ways,
  required,
  onChange,
}: {
  label: string;
  matcher: UrlMatcher;
  ways: readonly (typeof urlWays)[number][];
  required: boolean;
  onChange(matcher: UrlMatcher): void;
}) {
  const { t } = useTranslation("editor");
  const { way, text } = readMatcher(matcher);
  return (
    <>
      <ChoiceField
        label={t("compare")}
        value={way}
        options={ways.map((value) => ({
          value,
          label: t(`compareBy.${value}`),
        }))}
        onChange={(next) =>
          onChange(next === "equals" ? text : ({ [next]: text } as UrlMatcher))
        }
      />
      <TextField
        label={label}
        value={text}
        required={required || way !== "equals"}
        onChange={(next) =>
          onChange(
            typeof matcher === "string"
              ? next
              : ({ [way]: next } as UrlMatcher),
          )
        }
      />
    </>
  );
}

const countWays = ["exactly", "min", "max", "between"] as const;

function CountFields({
  count,
  onChange,
}: {
  count: CountMatcher;
  onChange(count: CountMatcher): void;
}) {
  const { t } = useTranslation("editor");
  const { min, max } =
    typeof count === "number" ? { min: count, max: count } : count;
  const way =
    typeof count === "number"
      ? "exactly"
      : max === undefined
        ? "min"
        : min === undefined
          ? "max"
          : "between";
  const first = min ?? max ?? 1;
  const build = (
    next: (typeof countWays)[number],
    from: number,
    to = from,
  ): CountMatcher =>
    ({
      exactly: from,
      min: { min: from },
      max: { max: from },
      between: { min: from, max: to },
    })[next];
  return (
    <>
      <ChoiceField
        label={t("compare")}
        value={way}
        options={countWays.map((value) => ({
          value,
          label: t(`countBy.${value}`),
        }))}
        onChange={(next) => onChange(build(next, first, max))}
      />
      <NumberField
        label={t(way === "between" ? "countFrom" : "count")}
        value={way === "max" ? max : min}
        required
        onChange={(value = 0) => onChange(build(way, value, max))}
      />
      {way === "between" && (
        <NumberField
          label={t("countTo")}
          value={max}
          required
          check={() =>
            max !== undefined && max < first ? t("countOrder") : undefined
          }
          onChange={(value) => onChange(build(way, first, value))}
        />
      )}
    </>
  );
}

export function CheckFields({
  action,
  onChange,
}: {
  action: ExpectAction;
  onChange(action: ExpectAction): void;
}) {
  const { t } = useTranslation("editor");
  if ("url" in action) {
    return (
      <MatcherFields
        label={t("url")}
        matcher={action.url}
        ways={urlWays}
        required
        onChange={(url) => onChange({ url })}
      />
    );
  }
  const { locator, checks } = splitCheck(action);
  const { text, value, count } = checks;
  const change = (next: Checks, nextLocator: Locator = locator) =>
    onChange(joinCheck(nextLocator, next));
  return (
    <>
      <LocatorFields
        locator={locator}
        withoutText={text !== undefined || value !== undefined}
        onChange={(next) => change(checks, next)}
      />
      {text !== undefined && (
        <MatcherFields
          label={t("expectedText")}
          matcher={text}
          ways={textWays}
          required={false}
          onChange={(next) => change({ ...checks, text: next as TextMatcher })}
        />
      )}
      {value !== undefined && (
        <MatcherFields
          label={t("expectedValue")}
          matcher={value}
          ways={textWays}
          required={false}
          onChange={(next) => change({ ...checks, value: next as TextMatcher })}
        />
      )}
      {count !== undefined && (
        <CountFields
          count={count}
          onChange={(next) => change({ ...checks, count: next })}
        />
      )}
    </>
  );
}
