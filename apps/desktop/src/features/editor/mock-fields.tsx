import type { MockSummary, MockviaStatus } from "@probevia/protocol";
import type { Step, StepOf } from "@probevia/schema";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useProjectQuery } from "../../app/engine.js";
import { useNavigation } from "../../app/navigation.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { chosenEnvironment } from "../runs/environment.js";
import {
  ChoiceField,
  LongTextField,
  NumberField,
  TextField,
} from "./fields.js";

interface FieldsProps<Name extends "mock" | "expectMock"> {
  path: string;
  step: StepOf<Name>;
  onChange(step: Step): void;
}

function useMockvia(path: string) {
  const { saved } = useAppState();
  const { data: project } = useProjectQuery("project.summary", { path });
  const environment = chosenEnvironment(saved, project);
  const { data, refetch } = useProjectQuery("mockvia.status", {
    path,
    ...(environment === undefined ? {} : { environment }),
  });
  return { status: data, tryAgain: () => void refetch() };
}

function MockviaNotice({
  status,
  tryAgain,
}: {
  status: MockviaStatus | undefined;
  tryAgain(): void;
}) {
  const { t } = useTranslation("editor");
  const { go } = useNavigation();
  if (!status || status.state === "ready") return null;
  const isOff = status.state === "off";
  return (
    <Notice tone="warning" title={t(isOff ? "mockviaOff" : "mockviaClosed")}>
      <p>{t(isOff ? "mockviaOffHelp" : "mockviaClosedHelp")}</p>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {!isOff && (
          <Button size="small" onClick={tryAgain}>
            {t("tryAgain")}
          </Button>
        )}
        <Button size="small" onClick={() => go({ name: "settings" })}>
          {t("openSettings")}
        </Button>
      </div>
    </Notice>
  );
}

function NameField({
  label,
  value,
  known,
  required = false,
  help,
  onChange,
}: {
  label: string;
  value: string;
  known: readonly string[] | undefined;
  required?: boolean;
  help?: string;
  onChange(value: string): void;
}) {
  const { t } = useTranslation("editor");
  return (
    <TextField
      label={label}
      value={value}
      required={required}
      help={help}
      suggestions={known ?? []}
      check={(name) =>
        !known || known.includes(name) || name.includes("${")
          ? undefined
          : t("unknownMock")
      }
      onChange={onChange}
    />
  );
}

const idsOf = (items: readonly { id: string }[] | undefined) =>
  items?.map(({ id }) => id);

function MockRules({ mock }: { mock: MockSummary }) {
  const { t } = useTranslation("editor");
  const { matchers, defaultResponse } = mock;
  const rules = [
    ...matchers.flatMap(({ id, response }) =>
      response === undefined ? [] : [{ matcher: id, response }],
    ),
    ...(defaultResponse === undefined
      ? []
      : [{ matcher: t("mockDefault"), response: defaultResponse }]),
  ];
  if (rules.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-muted text-xs">
      <span>{t("mockRules")}</span>
      <ul aria-label={t("mockRules")} className="flex flex-col gap-0.5">
        {rules.map((rule) => (
          <li key={rule.matcher} className="[overflow-wrap:anywhere]">
            {t("mockRule", rule)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MockFields({ path, step, onChange }: FieldsProps<"mock">) {
  const { t } = useTranslation("editor");
  const { status, tryAgain } = useMockvia(path);
  const { mock } = step;
  const ready = status?.state === "ready" ? status : undefined;
  const chosen =
    "route" in mock
      ? ready?.mocks.find(({ id }) => id === mock.route)
      : undefined;
  const change = (next: typeof mock) => onChange({ ...step, mock: next });
  return (
    <>
      <MockviaNotice status={status} tryAgain={tryAgain} />
      <ChoiceField
        label={t("mockBy")}
        value={"preset" in mock ? "preset" : "response"}
        options={(["response", "preset"] as const).map((value) => ({
          value,
          label: t(`mockByIs.${value}`),
        }))}
        onChange={(by) =>
          change(by === "preset" ? { preset: "" } : { route: "", response: "" })
        }
      />
      {"preset" in mock ? (
        <NameField
          label={t("mockPreset")}
          value={mock.preset}
          known={ready?.presets}
          required
          help={t("mockHelp")}
          onChange={(preset) => change({ preset })}
        />
      ) : (
        <>
          <NameField
            label={t("mock")}
            value={mock.route}
            known={idsOf(ready?.mocks)}
            required
            onChange={(route) => change({ ...mock, route })}
          />
          <NameField
            label={t("mockResponse")}
            value={mock.response}
            known={idsOf(chosen?.responses)}
            required
            help={t("mockHelp")}
            onChange={(response) => change({ ...mock, response })}
          />
        </>
      )}
      {chosen && <MockRules mock={chosen} />}
    </>
  );
}

type Expected = StepOf<"expectMock">["expectMock"];
type Body = NonNullable<Expected["body"]>;
type Query = NonNullable<Expected["query"]>;

function readJson(text: string): Body[string] {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function writeValue(value: Body[string]): string {
  return typeof value === "string" && readJson(value) === value
    ? value
    : JSON.stringify(value);
}

function readEntries(text: string): Body {
  return Object.fromEntries(
    text.split("\n").flatMap((line) => {
      const [name = "", ...value] = line.split(":");
      return name.trim() === ""
        ? []
        : [[name.trim(), readJson(value.join(":").trim())]];
    }),
  );
}

const readQuery = (text: string): Query =>
  Object.fromEntries(
    Object.entries(readEntries(text)).map(([name, value]) => [
      name,
      value !== null && typeof value === "object"
        ? JSON.stringify(value)
        : (value ?? "null"),
    ]),
  );

const writeEntries = (entries: Body = {}) =>
  Object.entries(entries)
    .map(([name, value]) => `${name}: ${writeValue(value)}`)
    .join("\n");

function EntriesField<Entries extends Body>({
  label,
  value,
  read,
  onChange,
}: {
  label: string;
  value: Entries | undefined;
  read(text: string): Entries;
  onChange(value: Entries | undefined): void;
}) {
  const { t } = useTranslation("editor");
  const written = writeEntries(value);
  const [typed, type] = useState(written);
  const isCurrent = writeEntries(read(typed)) === written;
  return (
    <LongTextField
      label={label}
      value={isCurrent ? typed : written}
      help={t("entriesHelp")}
      onChange={(text) => {
        type(text);
        const entries = read(text);
        onChange(Object.keys(entries).length > 0 ? entries : undefined);
      }}
    />
  );
}

export function ExpectMockFields({
  path,
  step,
  onChange,
}: FieldsProps<"expectMock">) {
  const { t } = useTranslation("editor");
  const { status, tryAgain } = useMockvia(path);
  const { expectMock } = step;
  const ready = status?.state === "ready" ? status : undefined;
  const chosen = ready?.mocks.find(({ id }) => id === expectMock.route);
  const change = (
    name: Exclude<keyof Expected, "route">,
    value: Expected[typeof name],
  ) => {
    const { [name]: _former, ...others } = expectMock;
    const isEmpty = value === undefined || value === "";
    onChange({
      ...step,
      expectMock: isEmpty ? others : { ...others, [name]: value },
    });
  };
  return (
    <>
      <MockviaNotice status={status} tryAgain={tryAgain} />
      <NameField
        label={t("mock")}
        value={expectMock.route}
        known={idsOf(ready?.mocks)}
        required
        onChange={(route) =>
          onChange({ ...step, expectMock: { ...expectMock, route } })
        }
      />
      <NameField
        label={t("expectedResponse")}
        value={expectMock.response ?? ""}
        known={idsOf(chosen?.responses)}
        help={t("anyIfEmpty")}
        onChange={(response) => change("response", response)}
      />
      <NameField
        label={t("expectedMatcher")}
        value={expectMock.matcher ?? ""}
        known={idsOf(chosen?.matchers)}
        help={t("anyIfEmpty")}
        onChange={(matcher) => change("matcher", matcher)}
      />
      <EntriesField
        label={t("sentBody")}
        value={expectMock.body}
        read={readEntries}
        onChange={(body) => change("body", body)}
      />
      <EntriesField
        label={t("sentQuery")}
        value={expectMock.query}
        read={readQuery}
        onChange={(query) => change("query", query)}
      />
      <NumberField
        label={t("mockTimes")}
        value={expectMock.times}
        help={t("mockTimesHelp")}
        onChange={(times) => change("times", times)}
      />
    </>
  );
}
