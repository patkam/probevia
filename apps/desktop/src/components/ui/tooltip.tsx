import { Tooltip as Base } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";

export function Tooltip({
  text,
  children,
}: {
  text: string;
  children: ReactNode;
}) {
  return (
    <Base.Root>
      <Base.Trigger
        delay={150}
        closeOnClick={false}
        render={
          <span className="underline decoration-dotted underline-offset-4" />
        }
      >
        {children}
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner sideOffset={6} className="z-50">
          <Base.Popup
            role="tooltip"
            className="max-w-[360px] rounded bg-ink px-2 py-1 text-surface text-xs [overflow-wrap:anywhere]"
          >
            {text}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
