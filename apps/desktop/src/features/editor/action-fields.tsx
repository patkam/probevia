import type { FlowSummary } from "@probevia/protocol";
import {
  durationSchema,
  type Locator,
  type Scalar,
  type Step,
  type StepOf,
  stepActionSchemas,
  variableNameSchema,
} from "@probevia/schema";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { Select } from "../../components/ui/select.js";
import { Tick } from "../../components/ui/tick.js";
import { StepText } from "../tests/step-text.js";
import { CheckFields } from "./check-fields.js";
import {
  ChoiceField,
  ListField,
  LongTextField,
  NumberField,
  TextField,
} from "./fields.js";
import { LocatorFields } from "./locator-fields.js";
import { StorageFields } from "./storage-fields.js";

interface FieldsProps<Name extends string> {
  step: Extract<Step, Record<Name, unknown>>;
  onChange(step: Step): void;
}

const keyNames = [
  "Enter",
  "Tab",
  "Escape",
  "Backspace",
  "Delete",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ControlOrMeta+A",
] as const;

const emptyField: Locator = { label: "" };

export function useDurationCheck(): (value: string) => string | undefined {
  const { t } = useTranslation("settings");
  return (value) =>
    durationSchema.safeParse(value).success ? undefined : t("badTimeout");
}

function PressFields({ step, onChange }: FieldsProps<"press">) {
  const { t } = useTranslation("editor");
  const { press } = step;
  const { key, into } =
    typeof press === "string" ? { key: press, into: undefined } : press;
  const change = (nextKey: string, nextInto: Locator | undefined) =>
    onChange({
      ...step,
      press: nextInto ? { key: nextKey, into: nextInto } : nextKey,
    });
  return (
    <>
      <TextField
        label={t("key")}
        value={key}
        required
        suggestions={keyNames}
        help={t("keyHelp")}
        check={(value) =>
          stepActionSchemas.press.safeParse(value).success
            ? undefined
            : t("badKey")
        }
        onChange={(next) => change(next, into)}
      />
      <Tick
        label={t("pressInField")}
        checked={into !== undefined}
        onChange={(inField) => change(key, inField ? emptyField : undefined)}
      />
      {into && (
        <LocatorFields locator={into} onChange={(next) => change(key, next)} />
      )}
    </>
  );
}

function WaitFields({ step, onChange }: FieldsProps<"wait">) {
  const { t } = useTranslation("editor");
  const checkDuration = useDurationCheck();
  const { wait } = step;
  if (typeof wait === "string") {
    return (
      <TextField
        label={t("waitTime")}
        value={wait}
        required
        help={t("waitTimeHelp")}
        check={checkDuration}
        onChange={(next) => onChange({ ...step, wait: next })}
      />
    );
  }
  const states = ["visible", "hidden"] as const;
  return (
    <>
      <LocatorFields
        locator={wait.for}
        onChange={(next) => onChange({ ...step, wait: { ...wait, for: next } })}
      />
      <ChoiceField
        label={t("waitFor")}
        value={wait.state ?? "visible"}
        options={states.map((value) => ({
          value,
          label: t(`waitState.${value}`),
        }))}
        onChange={(state) => onChange({ ...step, wait: { ...wait, state } })}
      />
    </>
  );
}

function ScreenshotFields({ step, onChange }: FieldsProps<"screenshot">) {
  const { t } = useTranslation("editor");
  const { screenshot } = step;
  const { name, area = "page" } =
    typeof screenshot === "string" ? { name: screenshot } : screenshot;
  const areas = ["page", "fullPage", "element"] as const;
  return (
    <>
      <TextField
        label={t("screenshotName")}
        value={name}
        required
        help={t("screenshotNameHelp")}
        onChange={(next) =>
          onChange({
            ...step,
            screenshot:
              typeof screenshot === "string"
                ? next
                : { ...screenshot, name: next },
          })
        }
      />
      <ChoiceField
        label={t("area")}
        value={area}
        options={areas.map((value) => ({ value, label: t(`areaIs.${value}`) }))}
        onChange={(next) =>
          onChange({
            ...step,
            screenshot:
              next === "element"
                ? { name, area: next, element: { role: "img", name: "" } }
                : { name, area: next },
          })
        }
      />
      {typeof screenshot === "object" && "element" in screenshot && (
        <LocatorFields
          locator={screenshot.element}
          onChange={(element) =>
            onChange({ ...step, screenshot: { ...screenshot, element } })
          }
        />
      )}
    </>
  );
}

function FlowValues({
  flow,
  step,
  onChange,
}: {
  flow: FlowSummary;
  step: StepOf<"use">;
  onChange(step: Step): void;
}) {
  const given = step.with ?? {};
  const change = (name: string, value: string) => {
    const { [name]: _former, ...others } = given;
    const values: Record<string, Scalar> =
      value === "" ? others : { ...given, [name]: value };
    const { with: _with, ...plain } = step;
    onChange(
      Object.keys(values).length > 0 ? { ...plain, with: values } : plain,
    );
  };
  return (
    <>
      {Object.entries(flow.params).map(([name, preset]) => (
        <TextField
          key={name}
          label={name}
          value={String(given[name] ?? "")}
          required={preset === null}
          placeholder={preset === null ? undefined : String(preset)}
          onChange={(value) => change(name, value)}
        />
      ))}
      <ol className="rounded border border-line bg-canvas py-1 text-soft text-xs">
        {flow.steps.map((inner, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is read-only
          <li key={index} className="flex gap-2 px-2 py-0.5">
            <span className="text-muted">{`${index + 1}.`}</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <StepText step={inner} />
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function UseFields({
  path,
  step,
  onChange,
}: FieldsProps<"use"> & { path: string }) {
  const { t } = useTranslation("editor");
  const { data: flows } = useProjectQuery("flows.list", { path });
  if (!flows) return null;
  const chosen = flows.find(({ flow }) => flow === step.use);
  if (flows.length === 0) {
    return <p className="text-muted">{t("noFlows")}</p>;
  }
  const options = flows.map(({ flow, name }) => ({ value: flow, label: name }));
  if (!chosen) {
    options.unshift({ value: step.use, label: step.use || t("chooseFlow") });
  }
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span aria-hidden className="text-soft">
          {t("flow")}
        </span>
        <Select
          label={t("flow")}
          value={step.use}
          options={options}
          onChange={(use) => {
            const { with: _with, ...plain } = step as StepOf<"use">;
            onChange({ ...plain, use });
          }}
        />
      </div>
      {chosen && <FlowValues flow={chosen} step={step} onChange={onChange} />}
    </>
  );
}

function FileFields({ step, onChange }: FieldsProps<"file">) {
  const { t } = useTranslation("editor");
  const { path, expect } = step.file;
  const change = (name: keyof typeof expect, value: unknown) => {
    const { [name]: _former, ...others } = expect;
    const next = value === undefined ? others : { ...others, [name]: value };
    onChange({
      ...step,
      file: {
        path,
        expect: Object.keys(next).length > 0 ? next : { exists: true },
      },
    });
  };
  const sizeOrder = () =>
    (expect.sizeMin ?? 0) > (expect.sizeMax ?? Number.POSITIVE_INFINITY)
      ? t("sizeOrder")
      : undefined;
  return (
    <>
      <TextField
        label={t("filePath")}
        value={path}
        required
        help={t("filePathHelp")}
        onChange={(next) =>
          onChange({ ...step, file: { ...step.file, path: next } })
        }
      />
      <ChoiceField
        label={t("condition")}
        value={expect.exists === false ? "missing" : "exists"}
        options={(["exists", "missing"] as const).map((value) => ({
          value,
          label: t(`fileIs.${value}`),
        }))}
        onChange={(next) =>
          onChange({
            ...step,
            file: { path, expect: { exists: next === "exists" } },
          })
        }
      />
      {expect.exists !== false && (
        <>
          <TextField
            label={t("fileContains")}
            value={expect.contains ?? ""}
            onChange={(next) => change("contains", next || undefined)}
          />
          <NumberField
            label={t("sizeMin")}
            value={expect.sizeMin}
            onChange={(next) => change("sizeMin", next)}
          />
          <NumberField
            label={t("sizeMax")}
            value={expect.sizeMax}
            check={sizeOrder}
            onChange={(next) => change("sizeMax", next)}
          />
          <TextField
            label="SHA-256"
            value={expect.sha256 ?? ""}
            onChange={(next) => change("sha256", next || undefined)}
          />
        </>
      )}
    </>
  );
}

function ShellFields({ step, onChange }: FieldsProps<"shell">) {
  const { t } = useTranslation(["editor", "settings"]);
  const { shell } = step;
  const change = (name: keyof typeof shell, value: unknown) => {
    const { [name]: _former, ...others } = shell;
    onChange({
      ...step,
      shell: (value === undefined
        ? others
        : { ...others, [name]: value }) as typeof shell,
    });
  };
  return (
    <>
      <LongTextField
        label={t("command")}
        value={shell.run}
        required
        help={t("commandHelp")}
        onChange={(run) => onChange({ ...step, shell: { ...shell, run } })}
      />
      <TextField
        label={t("folder")}
        value={shell.cwd ?? ""}
        help={t("folderHelp")}
        onChange={(next) => change("cwd", next || undefined)}
      />
      <NumberField
        label={t("exitCode")}
        value={shell.expectExitCode}
        placeholder="0"
        onChange={(next) => change("expectExitCode", next)}
      />
      <TextField
        label={t("saveAs")}
        value={shell.saveAs ?? ""}
        help={t("saveAsHelp")}
        check={(value) =>
          variableNameSchema.safeParse(value).success
            ? undefined
            : t("settings:badVariable")
        }
        onChange={(next) => change("saveAs", next || undefined)}
      />
    </>
  );
}

export function ActionFields({
  path,
  step,
  onChange,
}: {
  path: string;
  step: Step;
  onChange(step: Step): void;
}): ReactNode {
  const { t } = useTranslation("editor");
  if ("goto" in step) {
    return (
      <TextField
        label={t("url")}
        value={step.goto}
        required
        help={t("gotoHelp")}
        onChange={(goto) => onChange({ ...step, goto })}
      />
    );
  }
  if ("click" in step) {
    return (
      <LocatorFields
        locator={step.click}
        onChange={(click) => onChange({ ...step, click })}
      />
    );
  }
  if ("hover" in step) {
    return (
      <LocatorFields
        locator={step.hover}
        onChange={(hover) => onChange({ ...step, hover })}
      />
    );
  }
  if ("type" in step) {
    const { type } = step;
    return (
      <>
        <LocatorFields
          locator={type.into}
          onChange={(into) => onChange({ ...step, type: { ...type, into } })}
        />
        <LongTextField
          label={t("typedText")}
          value={type.text}
          help={t("typedTextHelp")}
          onChange={(text) => onChange({ ...step, type: { ...type, text } })}
        />
      </>
    );
  }
  if ("select" in step) {
    const { select } = step;
    return (
      <>
        <LocatorFields
          locator={select.from}
          onChange={(from) =>
            onChange({ ...step, select: { ...select, from } })
          }
        />
        <ListField
          label={t("option")}
          value={select.option}
          onChange={(option) =>
            onChange({ ...step, select: { ...select, option } })
          }
        />
      </>
    );
  }
  if ("upload" in step) {
    const { upload } = step;
    return (
      <>
        <LocatorFields
          locator={upload.into}
          onChange={(into) =>
            onChange({ ...step, upload: { ...upload, into } })
          }
        />
        <ListField
          label={t("files")}
          value={upload.files}
          onChange={(files) =>
            onChange({ ...step, upload: { ...upload, files } })
          }
        />
      </>
    );
  }
  if ("press" in step) return <PressFields step={step} onChange={onChange} />;
  if ("wait" in step) return <WaitFields step={step} onChange={onChange} />;
  if ("screenshot" in step) {
    return <ScreenshotFields step={step} onChange={onChange} />;
  }
  if ("use" in step) {
    return <UseFields path={path} step={step} onChange={onChange} />;
  }
  if ("file" in step) return <FileFields step={step} onChange={onChange} />;
  if ("shell" in step) return <ShellFields step={step} onChange={onChange} />;
  if ("expect" in step) {
    return (
      <CheckFields
        action={step.expect}
        onChange={(expect) => onChange({ ...step, expect })}
      />
    );
  }
  if ("storage" in step) {
    return (
      <StorageFields
        action={step.storage}
        onChange={(storage) => onChange({ ...step, storage })}
      />
    );
  }
  return (
    <TextField
      label={t("downloadName")}
      value={step.download}
      required
      help={t("downloadHelp")}
      onChange={(download) => onChange({ ...step, download })}
    />
  );
}
