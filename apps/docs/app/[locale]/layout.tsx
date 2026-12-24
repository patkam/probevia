import "../../src/fonts";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { type LocaleParams, localeOf, staticLocales } from "../../src/params";
import { docsText } from "../../src/text";

export const dynamicParams = false;

export function generateStaticParams() {
  return staticLocales();
}

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeOf(props);
  return {
    title: {
      default: docsText[locale].metaTitle,
      template: "%s | Probevia Docs",
    },
    description: docsText[locale].lead,
  };
}

export default async function LocaleLayout(
  props: LocaleParams & { children: ReactNode },
) {
  const locale = await localeOf(props);
  return (
    <html lang={locale}>
      <body>{props.children}</body>
    </html>
  );
}
