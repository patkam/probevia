import type {
  LocatorTrial,
  PickedElement,
  PointedElement,
} from "@probevia/protocol";
import type { Locator, SimpleLocator, Step } from "@probevia/schema";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../app/engine.js";
import { useAttempt } from "../../app/failures.js";
import { Button, LinkButton } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Input } from "../../components/ui/input.js";
import { Select } from "../../components/ui/select.js";
import {
  type LocatorWay,
  locatorsIn,
  locatorText,
  locatorWays,
  searchedValue,
  textCheckLocator,
  wayOf,
  withMain,
} from "./locator-text.js";
import { clickStep, textStep, valueStep, visibleStep } from "./picked-steps.js";
import { Thumbnail } from "./thumbnail.js";

function useElementTitle() {
  const { t } = useTranslation("inspector");
  return ({ kind, name }: PointedElement) =>
    name === ""
      ? t(`kind.${kind}`)
      : t("tag", { kind: t(`kind.${kind}`), name });
}

export function PointingPanel({
  pointed,
  onCancel,
}: {
  pointed?: PointedElement | undefined;
  onCancel(): void;
}) {
  const { t } = useTranslation(["inspector", "common"]);
  const titleOf = useElementTitle();
  return (
    <Card
      aria-label={t("mode")}
      className="flex flex-col gap-2 border-accent p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t("mode")}</h2>
        <Button size="small" onClick={onCancel}>
          {t("common:cancel")}
        </Button>
      </div>
      <p className="text-soft">{t("pointHelp")}</p>
      <p
        aria-live="polite"
        className="rounded-[3px] bg-accent-soft px-2.5 py-2 [overflow-wrap:anywhere]"
      >
        {pointed ? titleOf(pointed) : t("nothingPointed")}
      </p>
    </Card>
  );
}

function Properties({ element }: { element: PickedElement }) {
  const { t } = useTranslation("inspector");
  const { kind, name, text, value, visible, enabled } = element;
  const yesNo = (is: boolean) => t(is ? "yes" : "no");
  const rows = [
    ["kind", t(`kind.${kind}`)],
    ["name", name || t("empty")],
    ...(value === undefined
      ? [["text", text || t("empty")] as const]
      : [["value", value || t("empty")] as const]),
    ["visible", yesNo(visible)],
    ["enabled", yesNo(enabled)],
  ] as const;
  return (
    <dl className="grid select-text grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-1">
      {rows.map(([row, shown]) => (
        <div key={row} className="contents">
          <dt className="text-muted">{t(`property.${row}`)}</dt>
          <dd className="line-clamp-4 [overflow-wrap:anywhere]">{shown}</dd>
        </div>
      ))}
    </dl>
  );
}

function LocatorForm({
  locator,
  onTry,
}: {
  locator: SimpleLocator;
  onTry(locator: SimpleLocator): void;
}) {
  const { t } = useTranslation("inspector");
  const [way, setWay] = useState<LocatorWay>(wayOf(locator));
  const [value, setValue] = useState(searchedValue(locator));
  const [name, setName] = useState(
    "role" in locator ? (locator.name ?? "") : "",
  );
  const submit = () => {
    const { frame } = locator;
    onTry({
      [way]: value.trim(),
      ...(way === "role" && name.trim() !== "" ? { name: name.trim() } : {}),
      ...(frame === undefined ? {} : { frame }),
    } as SimpleLocator);
  };
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() !== "") submit();
      }}
    >
      <div className="flex gap-1.5">
        <Select<LocatorWay>
          label={t("way")}
          value={way}
          options={locatorWays.map((item) => ({
            value: item,
            label: t(`wayName.${item}`),
          }))}
          onChange={setWay}
          className="w-[120px] shrink-0"
        />
        <Input
          aria-label={t("wayValue")}
          value={value}
          onChange={({ target }) => setValue(target.value)}
          className="font-mono"
        />
      </div>
      {way === "role" && (
        <Input
          aria-label={t("roleName")}
          placeholder={t("roleName")}
          value={name}
          onChange={({ target }) => setName(target.value)}
          className="font-mono"
        />
      )}
      <Button
        type="submit"
        size="small"
        className="self-start"
        disabled={value.trim() === ""}
      >
        {t("try")}
      </Button>
    </form>
  );
}

function TrialResult({ count }: { count: number }) {
  const { t } = useTranslation("inspector");
  const tone =
    count === 1
      ? "text-passed"
      : count === 0
        ? "text-failed"
        : "text-[#6b5210]";
  return (
    <p role="status" className={classNames("mt-1", tone)}>
      {count === 0
        ? t("found.none")
        : count === 1
          ? t("found.one")
          : t("found.many", { count })}
    </p>
  );
}

function LocatorSection({
  locator,
  onChange,
}: {
  locator: Locator;
  onChange(locator: Locator): void;
}) {
  const { t } = useTranslation("inspector");
  const call = useCall();
  const attempt = useAttempt();
  const [trial, setTrial] = useState<LocatorTrial>();
  const [editing, setEditing] = useState(false);
  const latest = useRef(0);
  const [main, ...spares] = locatorsIn(locator);

  const tryNow = async (wanted: SimpleLocator) => {
    latest.current += 1;
    const turn = latest.current;
    setTrial(undefined);
    await attempt(async () => {
      const result = await call("record.tryLocator", { locator: wanted });
      if (turn === latest.current) setTrial(result);
    });
  };
  const choose = (wanted: SimpleLocator) => {
    onChange(withMain(locator, wanted));
    void tryNow(wanted);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: tries the picked element once
  useEffect(() => void tryNow(main), []);

  const better = (trial?.better ?? []).filter(
    (item) => locatorText(item) !== locatorText(main),
  );
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-soft">{t("locator")}</h3>
      <div className="rounded-[3px] bg-canvas px-2.5 py-2">
        <code className="select-text font-mono text-xs [overflow-wrap:anywhere]">
          {locatorText(main)}
        </code>
        {trial && <TrialResult count={trial.count} />}
      </div>
      {trial && trial.count > 1 && better.length > 0 && (
        <LocatorChoices title={t("better")} choices={better} onUse={choose} />
      )}
      {editing ? (
        <LocatorForm key={locatorText(main)} locator={main} onTry={choose} />
      ) : (
        <LinkButton className="self-start" onClick={() => setEditing(true)}>
          {t("changeLocator")}
        </LinkButton>
      )}
      {spares.length > 0 && (
        <LocatorChoices title={t("spares")} choices={spares} onUse={choose} />
      )}
    </div>
  );
}

function LocatorChoices({
  title,
  choices,
  onUse,
}: {
  title: string;
  choices: readonly SimpleLocator[];
  onUse(locator: SimpleLocator): void;
}) {
  const { t } = useTranslation("inspector");
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted text-xs">{title}</span>
      <ul aria-label={title} className="flex flex-col gap-1">
        {choices.map((choice) => {
          const text = locatorText(choice);
          return (
            <li key={text} className="flex">
              <button
                type="button"
                title={t("use", { locator: text })}
                aria-label={t("use", { locator: text })}
                onClick={() => onUse(choice)}
                className="min-w-0 rounded-[3px] border border-line bg-white px-2 py-1 text-left font-mono text-xs [overflow-wrap:anywhere] hover:bg-[#f0f1f3]"
              >
                {text}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CheckWithValue({
  label,
  initial,
  action,
  onAdd,
}: {
  label: string;
  initial: string;
  action: string;
  onAdd(value: string): void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd(value);
      }}
    >
      <Input
        aria-label={label}
        value={value}
        onChange={({ target }) => setValue(target.value)}
      />
      <Button type="submit">{action}</Button>
    </form>
  );
}

function AddSteps({
  element,
  locator,
  onAdd,
}: {
  element: PickedElement;
  locator: Locator;
  onAdd(step: Step): void;
}) {
  const { t } = useTranslation("inspector");
  const { kind, text, value, thumbnail } = element;
  const target = { locator, ...(thumbnail === undefined ? {} : { thumbnail }) };
  const named = { kind: t(`kind.${kind}`) };
  const canCheckText = textCheckLocator(locator) !== undefined;
  const addText = (expected: string) => {
    const step = textStep(target, expected);
    if (step) onAdd(step);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-soft">{t("add")}</h3>
      <Button onClick={() => onAdd(clickStep(target))}>
        {t("addClick", named)}
      </Button>
      <Button onClick={() => onAdd(visibleStep(target))}>
        {t("addVisible", named)}
      </Button>
      {text !== "" && canCheckText && (
        <CheckWithValue
          label={t("expectedText")}
          initial={text}
          action={t("addText")}
          onAdd={addText}
        />
      )}
      {text !== "" && !canCheckText && (
        <p className="text-muted text-xs">{t("textNeedsOther")}</p>
      )}
      {value !== undefined && (
        <CheckWithValue
          label={t("expectedValue")}
          initial={value}
          action={t("addValue")}
          onAdd={(expected) => onAdd(valueStep(target, expected))}
        />
      )}
    </div>
  );
}

export function InspectorPanel({
  path,
  element,
  onAdd,
  onClose,
  children,
}: {
  path: string;
  element: PickedElement;
  onAdd(step: Step): void;
  onClose(): void;
  children?: (locator: Locator) => ReactNode;
}) {
  const { t } = useTranslation("inspector");
  const titleOf = useElementTitle();
  const [locator, setLocator] = useState(element.locator);
  const title = titleOf(element);
  return (
    <Card aria-label={title} className="flex flex-col gap-3 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 font-semibold [overflow-wrap:anywhere]">
          {title}
        </h2>
        <Button
          look="quiet"
          size="small"
          aria-label={t("close")}
          onClick={onClose}
        >
          <X size={14} aria-hidden />
        </Button>
      </div>
      {element.thumbnail && (
        <Thumbnail path={path} file={element.thumbnail} label={title} />
      )}
      <Properties element={element} />
      <LocatorSection locator={locator} onChange={setLocator} />
      <AddSteps element={element} locator={locator} onAdd={onAdd} />
      {children?.(locator)}
    </Card>
  );
}
