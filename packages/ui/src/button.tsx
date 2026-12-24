import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "./cn";

export const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 rounded border px-4.5 font-medium text-[15.5px] no-underline",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover",
        outline: "border-border bg-background text-foreground hover:bg-muted",
        inverted:
          "border-transparent bg-primary-foreground text-primary hover:bg-primary-foreground/90",
        invertedOutline:
          "border-primary-foreground/60 bg-transparent text-primary-foreground hover:bg-primary-foreground/15",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

type LinkButtonProps = ComponentProps<"a"> &
  VariantProps<typeof buttonVariants>;

export function LinkButton({ variant, className, ...props }: LinkButtonProps) {
  return (
    <a className={cn(buttonVariants({ variant }), className)} {...props} />
  );
}
