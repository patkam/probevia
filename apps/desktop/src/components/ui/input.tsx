import { type ComponentProps, useRef, useState } from "react";
import { classNames } from "./class-names.js";

const inputClass =
  "min-h-7 w-full min-w-0 select-text rounded border border-control bg-surface px-2 text-[13px] text-ink aria-invalid:border-failed disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      spellCheck={false}
      autoComplete="off"
      className={classNames(inputClass, className)}
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      spellCheck={false}
      className={classNames(inputClass, "resize-y py-1", className)}
      {...props}
    />
  );
}

interface SavedInputProps
  extends Omit<ComponentProps<"input">, "value" | "onChange"> {
  value: string;
  check?(value: string): string | undefined;
  onSave(value: string): Promise<unknown> | unknown;
}

export function SavedInput({
  value,
  check,
  onSave,
  ...props
}: SavedInputProps) {
  const [draft, setDraft] = useState<string>();
  const text = draft ?? value;
  const problem = draft === undefined ? undefined : check?.(text.trim());
  const saving = useRef<string>(undefined);
  const save = async () => {
    const next = text.trim();
    if (draft === undefined || problem !== undefined) return;
    if (saving.current === next) return;
    saving.current = next;
    if (next !== value) await onSave(next);
    saving.current = undefined;
    setDraft(undefined);
  };
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <Input
        {...props}
        value={text}
        aria-invalid={problem !== undefined}
        onChange={({ target }) => setDraft(target.value)}
        onBlur={save}
        onKeyDown={({ key }) => {
          if (key === "Enter") void save();
          if (key === "Escape") setDraft(undefined);
        }}
      />
      {problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </span>
  );
}

export function FieldProblem(props: ComponentProps<"span">) {
  return <span role="alert" className="text-xs text-failed" {...props} />;
}
