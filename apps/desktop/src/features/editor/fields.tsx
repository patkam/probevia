import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { FieldProblem, Input, TextArea } from "../../components/ui/input.js";
import { Segmented } from "../../components/ui/segmented.js";
import { variablesIn } from "./used-variables.js";

export const MissingVariables = createContext<(name: string) => boolean>(
  () => false,
);

interface FieldProps {
  label: string;
  help?: ReactNode;
  problem?: string | undefined;
  text?: unknown;
  children(id: string, invalid: boolean): ReactNode;
}

function Field({ label, help, problem, text, children }: FieldProps) {
  const { t } = useTranslation("editor");
  const id = useId();
  const isMissing = useContext(MissingVariables);
  const missing = variablesIn(text).filter(isMissing);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-soft">
        {label}
      </label>
      {children(id, problem !== undefined)}
      {problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
      {missing.length > 0 && (
        <span role="status" className="text-[#6b5210] text-xs">
          {t("missingVariable", {
            names: missing.map((name) => `\${${name}}`).join(", "),
          })}
        </span>
      )}
      {help && <span className="text-muted text-xs">{help}</span>}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  required?: boolean;
  check?(value: string): string | undefined;
  help?: ReactNode;
  placeholder?: string | undefined;
  suggestions?: readonly string[];
}

export function TextField({
  label,
  value,
  onChange,
  required = false,
  check,
  help,
  placeholder,
  suggestions,
}: TextFieldProps) {
  const { t } = useTranslation("editor");
  const problem =
    value === "" ? (required ? t("required") : undefined) : check?.(value);
  return (
    <Field label={label} help={help} problem={problem} text={value}>
      {(id, invalid) => (
        <>
          <Input
            id={id}
            value={value}
            placeholder={placeholder}
            aria-invalid={invalid}
            list={suggestions && `${id}-list`}
            onChange={({ target }) => onChange(target.value)}
          />
          {suggestions && (
            <datalist id={`${id}-list`}>
              {suggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
        </>
      )}
    </Field>
  );
}

export function LongTextField({
  label,
  value,
  onChange,
  required = false,
  help,
}: Pick<TextFieldProps, "label" | "value" | "onChange" | "required" | "help">) {
  const { t } = useTranslation("editor");
  const problem = required && value === "" ? t("required") : undefined;
  return (
    <Field label={label} help={help} problem={problem} text={value}>
      {(id, invalid) => (
        <TextArea
          id={id}
          value={value}
          aria-invalid={invalid}
          rows={Math.min(value.split("\n").length, 8)}
          onChange={({ target }) => onChange(target.value)}
        />
      )}
    </Field>
  );
}

const readLines = (text: string): string | string[] => {
  const [first = "", ...others] = text.split("\n").filter(Boolean);
  return others.length > 0 ? [first, ...others] : first;
};

const linesOf = (value: string | string[]) => [value].flat().join("\n");

export function ListField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | string[];
  onChange(value: string | string[]): void;
}) {
  const { t } = useTranslation("editor");
  const [typed, type] = useState(linesOf(value));
  const isCurrent = linesOf(readLines(typed)) === linesOf(value);
  return (
    <LongTextField
      label={label}
      value={isCurrent ? typed : linesOf(value)}
      required
      help={t("onePerLine")}
      onChange={(text) => {
        type(text);
        onChange(readLines(text));
      }}
    />
  );
}

const readNumber = (text: string, required: boolean) => {
  if (text === "" && !required) return undefined;
  return /^\d+$/.test(text) ? Number(text) : Number.NaN;
};

const numberText = (value: number | undefined) =>
  value === undefined || Number.isNaN(value) ? "" : String(value);

export function NumberField({
  label,
  value,
  onChange,
  required = false,
  check,
  help,
  placeholder,
}: {
  label: string;
  value: number | undefined;
  onChange(value: number | undefined): void;
  required?: boolean;
  check?: (() => string | undefined) | undefined;
  help?: ReactNode;
  placeholder?: string;
}) {
  const { t } = useTranslation("editor");
  const [latest, type] = useState(numberText(value));
  const isCurrent = Object.is(readNumber(latest, required), value);
  const typed = isCurrent ? latest : numberText(value);
  const problem =
    typed === "" && required
      ? t("required")
      : Number.isNaN(value)
        ? t("notNumber")
        : check?.();
  return (
    <Field label={label} help={help} problem={problem}>
      {(id, invalid) => (
        <Input
          id={id}
          inputMode="numeric"
          value={typed}
          placeholder={placeholder}
          aria-invalid={invalid}
          onChange={({ target }) => {
            type(target.value);
            onChange(readNumber(target.value, required));
          }}
        />
      )}
    </Field>
  );
}

export function ChoiceField<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange(value: Value): void;
}) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <span aria-hidden className="text-soft">
        {label}
      </span>
      <Segmented
        label={label}
        value={value}
        options={options}
        onChange={onChange}
      />
    </div>
  );
}

export function TickField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5">
      <input
        type="checkbox"
        checked={value}
        onChange={({ target }) => onChange(target.checked)}
      />
      {label}
    </label>
  );
}
