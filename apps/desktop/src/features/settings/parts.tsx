import type { ConfigChange, ProjectSettings } from "@probevia/protocol";
import { Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button.js";
import { FieldProblem, Input } from "../../components/ui/input.js";

export type Save = (...changes: ConfigChange[]) => Promise<boolean>;

export interface SectionProps {
  settings: ProjectSettings;
  save: Save;
}

export function Line({
  label,
  htmlFor,
  help,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] items-start gap-3">
      <label
        htmlFor={htmlFor}
        className="min-w-0 pt-1 text-soft [overflow-wrap:anywhere]"
      >
        {label}
      </label>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-start gap-1.5">{children}</div>
        {help && <span className="text-muted text-xs">{help}</span>}
      </div>
    </div>
  );
}

export function RemoveButton({
  name,
  onClick,
}: {
  name: string;
  onClick(): void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      look="quiet"
      aria-label={t("removeItem", { name })}
      onClick={onClick}
    >
      <X size={14} aria-hidden />
    </Button>
  );
}

export function NewEntry({
  nameLabel,
  nameHint,
  valueLabel,
  valueHint,
  addLabel,
  checkName,
  checkValue,
  onAdd,
}: {
  nameLabel: string;
  nameHint?: string;
  valueLabel?: string;
  valueHint?: string;
  addLabel: string;
  checkName(name: string): string | undefined;
  checkValue?(value: string): string | undefined;
  onAdd(name: string, value: string): Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [tried, setTried] = useState(false);
  const problem = checkName(name) ?? checkValue?.(value);
  const add = async () => {
    setTried(problem !== undefined);
    if (problem !== undefined) return;
    if (!(await onAdd(name.trim(), value.trim()))) return;
    setName("");
    setValue("");
  };
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={nameLabel}
          placeholder={nameHint ?? (valueLabel ? t("name") : nameLabel)}
          value={name}
          onChange={({ target }) => setName(target.value)}
          className={valueLabel && "max-w-[144px]"}
        />
        {valueLabel && (
          <Input
            aria-label={valueLabel}
            placeholder={valueHint ?? t("value")}
            value={value}
            onChange={({ target }) => setValue(target.value)}
          />
        )}
        <Button type="submit">
          <Plus size={14} aria-hidden />
          {addLabel}
        </Button>
      </div>
      {tried && problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </form>
  );
}
