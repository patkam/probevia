import {
  durationSchema,
  type Locator,
  type Step,
  stepActionSchemas,
  variableNameSchema,
} from "@probevia/schema";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { Tick } from "../../components/ui/tick.js";
import {
  CheckFields,
  MatcherFields,
  type TextMatcher,
  textWays,
} from "./check-fields.js";
import {
  ChoiceField,
  ListField,
  LongTextField,
  NumberField,
  TextField,
} from "./fields.js";
import { LocatorFields } from "./locator-fields.js";
import { ExpectMockFields, MockFields } from "./mock-fields.js";
import { changeKind } from "./step-kinds.js";
import { StorageFields } from "./storage-fields.js";
import { UseFields } from "./use-fields.js";
import { latestFile } from "./used-variables.js";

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
      <>
        <TextField
          label={t("waitTime")}
          value={wait}
          required
          help={t("waitTimeHelp")}
          check={checkDuration}
          onChange={(next) => onChange({ ...step, wait: next })}
        />
        <Notice tone="warning" title={t("waitTimeWarning")}>
          <p>{t("waitTimeAdvice")}</p>
          <div className="pt-1">
            <Button
              size="small"
              onClick={() => onChange(changeKind(step, "waitElement"))}
            >
              {t("waitForElement")}
            </Button>
          </div>
        </Notice>
      </>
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
  const isLatest = path === latestFile;
  const changePath = (next: string) =>
    onChange({ ...step, file: { path: next, expect } });
  return (
    <>
      <ChoiceField
        label={t("fileFrom")}
        value={isLatest ? "latest" : "path"}
        options={(["latest", "path"] as const).map((value) => ({
          value,
          label: t(`fileFromIs.${value}`),
        }))}
        onChange={(next) => changePath(next === "latest" ? latestFile : "")}
      />
      {!isLatest && (
        <TextField
          label={t("filePath")}
          value={path}
          required
          help={t("filePathHelp")}
          onChange={changePath}
        />
      )}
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
          <Tick
            label={t("fileNotEmpty")}
            checked={(expect.sizeMin ?? 0) > 0}
            onChange={(filled) => change("sizeMin", filled ? 1 : undefined)}
          />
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

function VariableNameField({
  label,
  value,
  required = false,
  onChange,
}: {
  label: string;
  value: string;
  required?: boolean;
  onChange(value: string): void;
}) {
  const { t } = useTranslation(["editor", "settings"]);
  return (
    <TextField
      label={label}
      value={value}
      required={required}
      help={t("saveAsHelp")}
      check={(name) =>
        variableNameSchema.safeParse(name).success
          ? undefined
          : t("settings:badVariable")
      }
      onChange={onChange}
    />
  );
}

function DialogFields({ step, onChange }: FieldsProps<"dialog">) {
  const { t } = useTranslation("editor");
  const { dialog } = step;
  const { answer, text, message } =
    typeof dialog === "string"
      ? { answer: dialog, text: undefined, message: undefined }
      : dialog;
  const change = (next: {
    answer?: typeof answer;
    text?: string | undefined;
    message?: TextMatcher | undefined;
  }) => {
    const all = { answer, text, message, ...next };
    const details = {
      ...(all.answer === "dismiss" || all.text === undefined
        ? {}
        : { text: all.text }),
      ...(all.message === undefined ? {} : { message: all.message }),
    };
    onChange({
      ...step,
      dialog:
        Object.keys(details).length === 0
          ? all.answer
          : { answer: all.answer, ...details },
    });
  };
  return (
    <>
      <p className="text-soft">{t("dialogHelp")}</p>
      <ChoiceField
        label={t("dialogAnswer")}
        value={answer}
        options={(["accept", "dismiss"] as const).map((value) => ({
          value,
          label: t(`dialogAnswerIs.${value}`),
        }))}
        onChange={(next) => change({ answer: next })}
      />
      {answer === "accept" && (
        <Tick
          label={t("dialogHasText")}
          checked={text !== undefined}
          onChange={(filled) => change({ text: filled ? "" : undefined })}
        />
      )}
      {text !== undefined && (
        <TextField
          label={t("dialogText")}
          value={text}
          help={t("variableHint")}
          onChange={(next) => change({ text: next })}
        />
      )}
      <Tick
        label={t("dialogHasMessage")}
        checked={message !== undefined}
        onChange={(checked) =>
          change({ message: checked ? { contains: "" } : undefined })
        }
      />
      {message !== undefined && (
        <MatcherFields
          label={t("dialogMessage")}
          matcher={message}
          ways={textWays}
          required
          onChange={(next) => change({ message: next as TextMatcher })}
        />
      )}
    </>
  );
}

function TabFields({ step, onChange }: FieldsProps<"tab">) {
  const { t } = useTranslation("editor");
  const { tab } = step;
  return (
    <>
      <ChoiceField
        label={t("tabAction")}
        value={tab === "close" ? "close" : "go"}
        options={(["go", "close"] as const).map((value) => ({
          value,
          label: t(`tabActionIs.${value}`),
        }))}
        onChange={(next) =>
          onChange({ ...step, tab: next === "close" ? next : 2 })
        }
      />
      {tab !== "close" && (
        <NumberField
          label={t("tabNumber")}
          value={tab}
          required
          help={t("tabNumberHelp")}
          check={() => (tab < 1 ? t("tabNumberHelp") : undefined)}
          onChange={(next = 0) => onChange({ ...step, tab: next })}
        />
      )}
    </>
  );
}

function ReadFields({ step, onChange }: FieldsProps<"read">) {
  const { t } = useTranslation("editor");
  const { read } = step;
  const { match, ...whole } = read;
  return (
    <>
      <LocatorFields
        locator={read.from}
        onChange={(from) => onChange({ ...step, read: { ...read, from } })}
      />
      <VariableNameField
        label={t("readAs")}
        value={read.saveAs}
        required
        onChange={(saveAs) => onChange({ ...step, read: { ...read, saveAs } })}
      />
      <TextField
        label={t("readMatch")}
        value={match ?? ""}
        help={t("readMatchHelp")}
        check={(value) =>
          stepActionSchemas.read.shape.match.safeParse(value).success
            ? undefined
            : t("badPattern")
        }
        onChange={(next) =>
          onChange({ ...step, read: next ? { ...read, match: next } : whole })
        }
      />
    </>
  );
}

function ShellFields({ step, onChange }: FieldsProps<"shell">) {
  const { t } = useTranslation("editor");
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
      <VariableNameField
        label={t("saveAs")}
        value={shell.saveAs ?? ""}
        onChange={(next) => change("saveAs", next || undefined)}
      />
    </>
  );
}

export function ActionFields({
  path,
  file,
  step,
  onChange,
}: {
  path: string;
  file: string;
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
  if ("doubleClick" in step) {
    return (
      <LocatorFields
        locator={step.doubleClick}
        onChange={(doubleClick) => onChange({ ...step, doubleClick })}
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
    return (
      <UseFields path={path} file={file} step={step} onChange={onChange} />
    );
  }
  if ("file" in step) return <FileFields step={step} onChange={onChange} />;
  if ("shell" in step) return <ShellFields step={step} onChange={onChange} />;
  if ("dialog" in step) return <DialogFields step={step} onChange={onChange} />;
  if ("tab" in step) return <TabFields step={step} onChange={onChange} />;
  if ("read" in step) return <ReadFields step={step} onChange={onChange} />;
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
  if ("mock" in step) {
    return <MockFields path={path} step={step} onChange={onChange} />;
  }
  if ("expectMock" in step) {
    return <ExpectMockFields path={path} step={step} onChange={onChange} />;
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
