import "../../src/fonts";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { messages } from "../../src/messages";
import { type LocaleParams, localeOf, staticLocales } from "../../src/params";

export const dynamicParams = false;

export function generateStaticParams() {
  return staticLocales();
}

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await localeOf(props);
  return {
    title: messages[locale].title,
    description: messages[locale].description,
    alternates: { languages: { th: "/th/", en: "/en/" } },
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
