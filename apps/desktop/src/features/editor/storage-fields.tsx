import { useTranslation } from "react-i18next";
import { Tick } from "../../components/ui/tick.js";
import { ChoiceField, TextField } from "./fields.js";
import type { StorageAction } from "./step-kinds.js";

const types = ["localStorage", "sessionStorage", "cookie"] as const;
const conditions = ["equals", "contains", "exists", "missing"] as const;

type StoreType = (typeof types)[number];
type CheckAction = Extract<StorageAction, { expect: unknown }>;
type CookieAction = Extract<StorageAction, { set: true; type: "cookie" }>;

function withType(action: StorageAction, type: StoreType): StorageAction {
  if (!("set" in action) || type === "cookie") {
    return { ...action, type } as StorageAction;
  }
  const { key, value } = action;
  return { type, key, value, set: true };
}

function without<Action extends object>(
  action: Action,
  name: keyof Action,
  value: unknown,
): Action {
  const { [name]: _former, ...others } = action;
  const isEmpty = value === "" || value === false;
  return (isEmpty ? others : { ...others, [name]: value }) as Action;
}

function readCondition({ expect }: CheckAction): {
  condition: (typeof conditions)[number];
  text: string;
} {
  if ("equals" in expect) return { condition: "equals", text: expect.equals };
  if ("contains" in expect) {
    return { condition: "contains", text: expect.contains };
  }
  return { condition: expect.exists ? "exists" : "missing", text: "" };
}

function conditionOf(
  condition: (typeof conditions)[number],
  text: string,
): CheckAction["expect"] {
  if (condition === "equals") return { equals: text };
  if (condition === "contains") return { contains: text };
  return { exists: condition === "exists" };
}

function ConditionFields({
  action,
  onChange,
}: {
  action: CheckAction;
  onChange(action: CheckAction): void;
}) {
  const { t } = useTranslation("editor");
  const { condition, text } = readCondition(action);
  const change = (next: typeof condition, nextText: string) =>
    onChange({ ...action, expect: conditionOf(next, nextText) });
  return (
    <>
      <ChoiceField
        label={t("condition")}
        value={condition}
        options={conditions.map((value) => ({
          value,
          label: t(`conditionIs.${value}`),
        }))}
        onChange={(next) => change(next, text)}
      />
      {(condition === "equals" || condition === "contains") && (
        <TextField
          label={t("expectedValue")}
          value={text}
          required={condition === "contains"}
          help={t("variableHint")}
          onChange={(next) => change(condition, next)}
        />
      )}
    </>
  );
}

function CookieFields({
  action,
  onChange,
}: {
  action: CookieAction;
  onChange(action: CookieAction): void;
}) {
  const { t } = useTranslation("editor");
  return (
    <>
      <TextField
        label={t("cookieDomain")}
        value={action.domain ?? ""}
        help={t("cookieDomainHelp")}
        onChange={(domain) => onChange(without(action, "domain", domain))}
      />
      <TextField
        label={t("cookiePath")}
        value={action.path ?? ""}
        placeholder="/"
        onChange={(path) => onChange(without(action, "path", path))}
      />
      <div className="flex flex-wrap gap-3">
        <Tick
          label="httpOnly"
          checked={action.httpOnly ?? false}
          onChange={(value) => onChange(without(action, "httpOnly", value))}
        />
        <Tick
          label="secure"
          checked={action.secure ?? false}
          onChange={(value) => onChange(without(action, "secure", value))}
        />
      </div>
    </>
  );
}

export function StorageFields({
  action,
  onChange,
}: {
  action: StorageAction;
  onChange(action: StorageAction): void;
}) {
  const { t } = useTranslation("editor");
  return (
    <>
      <ChoiceField
        label={t("store")}
        value={action.type}
        options={types.map((value) => ({
          value,
          label: value === "cookie" ? "Cookie" : value,
        }))}
        onChange={(type) => onChange(withType(action, type))}
      />
      {"key" in action && (
        <TextField
          label={t("storageKey")}
          value={action.key}
          required
          onChange={(key) => onChange({ ...action, key })}
        />
      )}
      {"set" in action && (
        <TextField
          label={t("value")}
          value={action.value}
          help={t("variableHint")}
          onChange={(value) => onChange({ ...action, value })}
        />
      )}
      {"set" in action && action.type === "cookie" && (
        <CookieFields action={action} onChange={onChange} />
      )}
      {"expect" in action && (
        <ConditionFields action={action} onChange={onChange} />
      )}
    </>
  );
}
