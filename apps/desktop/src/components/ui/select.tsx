import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { classNames } from "./class-names.js";

interface SelectProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange(value: Value): void;
  className?: string;
}

export function Select<Value extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SelectProps<Value>) {
  return (
    <Base.Root
      items={options}
      value={value}
      onValueChange={(next) => next !== null && onChange(next)}
    >
      <Base.Trigger
        aria-label={label}
        className={classNames(
          "flex min-h-7 min-w-0 cursor-pointer items-center justify-between gap-2 rounded border border-control bg-surface px-2 text-left hover:bg-hover",
          className,
        )}
      >
        <Base.Value className="truncate" />
        <ChevronDown size={14} aria-hidden className="shrink-0" />
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          sideOffset={4}
          alignItemWithTrigger={false}
          className="z-50"
        >
          <Base.Popup className="max-h-[60vh] min-w-(--anchor-width) overflow-y-auto rounded border border-control bg-surface p-1 shadow-[0_6px_18px_rgba(0,0,0,0.12)] outline-none">
            {options.map((option) => (
              <Base.Item
                key={option.value}
                value={option.value}
                className="flex min-h-7 cursor-pointer items-center justify-between gap-3 rounded px-2 outline-none data-highlighted:bg-hover-strong"
              >
                <Base.ItemText>{option.label}</Base.ItemText>
                <Base.ItemIndicator>
                  <Check size={14} aria-hidden />
                </Base.ItemIndicator>
              </Base.Item>
            ))}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
