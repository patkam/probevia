import type { ComponentProps } from "react";
import { classNames } from "./class-names.js";

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <table
      className={classNames(
        "w-full table-fixed border-separate border-spacing-0 overflow-clip rounded border border-line bg-white [&_tbody_tr:last-child>*]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

export function HeadCell({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={classNames(
        "border-line border-b bg-[#f4f5f6] px-2.5 py-[7px] text-left font-medium text-muted text-xs",
        className,
      )}
      {...props}
    />
  );
}

export function Cell({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      className={classNames(
        "border-hairline border-b px-2.5 py-[7px] text-left align-middle",
        className,
      )}
      {...props}
    />
  );
}
