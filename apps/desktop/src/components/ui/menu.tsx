import { Menu as Base } from "@base-ui/react/menu";
import type { ComponentProps, ReactElement, ReactNode } from "react";

interface MenuProps {
  trigger: ReactElement;
  children: ReactNode;
  align?: "start" | "end";
}

export function Menu({ trigger, children, align = "start" }: MenuProps) {
  return (
    <Base.Root modal={false}>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner sideOffset={4} align={align} className="z-20">
          <Base.Popup className="flex max-h-[70vh] min-w-(--anchor-width) flex-col overflow-y-auto rounded border border-control bg-surface p-1 shadow-[0_6px_18px_rgba(0,0,0,0.12)] outline-none">
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

export function MenuItem(props: ComponentProps<typeof Base.Item>) {
  return (
    <Base.Item
      className="flex min-h-7 cursor-pointer items-center gap-2 rounded px-2 outline-none data-highlighted:bg-hover-strong"
      {...props}
    />
  );
}

export function MenuLine() {
  return <Base.Separator className="my-1 h-px shrink-0 bg-hairline" />;
}
