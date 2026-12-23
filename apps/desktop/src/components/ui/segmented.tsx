interface SegmentedProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string; lang?: string }[];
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
      className="inline-flex gap-0.5 rounded bg-[#e6e8ec] p-[3px]"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="min-h-6 whitespace-nowrap rounded-[3px] px-2.5 text-soft text-xs aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-[0_0_0_1px_var(--color-control)]"
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
