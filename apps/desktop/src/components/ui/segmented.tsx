import type { LucideIcon } from "lucide-react";

interface SegmentedProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly {
    value: Value;
    label: string;
    lang?: string;
    icon?: LucideIcon;
  }[];
  onChange(value: Value): void;
}

export function Segmented<Value extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<Value>) {
  return (
    <fieldset
      aria-label={label}
      className="inline-flex gap-0.5 rounded bg-track p-[3px]"
    >
      {options.map(({ icon: Icon, ...option }) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2.5 text-soft text-xs aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-[0_0_0_1px_var(--color-control)]"
        >
          {Icon && <Icon size={14} aria-hidden />}
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
