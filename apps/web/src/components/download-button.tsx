"use client";

import { type buttonVariants, LinkButton } from "@probevia/ui";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { useSystem } from "../system";

type Variant = NonNullable<Parameters<typeof buttonVariants>[0]>["variant"];

export function DownloadButton({
  variant,
  ...props
}: { variant?: Variant } & Omit<ComponentProps<"a">, "href">) {
  const text = useTranslations("systems");
  return (
    <LinkButton href={`/${useLocale()}/download`} variant={variant} {...props}>
      {text(useSystem())}
    </LinkButton>
  );
}
