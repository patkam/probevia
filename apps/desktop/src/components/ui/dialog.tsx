import { Dialog as Base } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { classNames } from "./class-names.js";

const sizes = {
  normal: "w-[520px]",
  picture: "w-fit",
} as const;

interface DialogProps {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof sizes;
  onClose(): void;
}

export function Dialog({
  title,
  children,
  footer,
  size = "normal",
  onClose,
}: DialogProps) {
  return (
    <Base.Root open onOpenChange={(open) => !open && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="fixed inset-0 z-30 bg-[#14161b]/35" />
        <Base.Popup
          className={classNames(
            "fixed top-1/2 left-1/2 z-40 flex max-h-[90vh] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded border border-line bg-white shadow-[0_12px_32px_rgba(0,0,0,0.2)] outline-none",
            sizes[size],
          )}
        >
          <Base.Title className="border-line border-b px-3.5 py-2.5 font-semibold text-[13px]">
            {title}
          </Base.Title>
          <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto p-3.5">
            {children}
          </div>
          {footer && (
            <div className="flex items-center justify-end gap-1.5 border-line border-t px-3.5 py-2.5">
              {footer}
            </div>
          )}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
