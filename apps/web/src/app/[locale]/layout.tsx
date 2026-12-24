import {
  isLanguage,
  type Language,
  LanguageFromLink,
  languages,
} from "@probevia/ui";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { webAddress } from "../../addresses";
import { messagesOf } from "../../messages";
import "../globals.css";

export const dynamicParams = false;

export const metadata: Metadata = {
  metadataBase: new URL(webAddress),
};

export const generateStaticParams = () =>
  languages.map((locale) => ({ locale }));

interface LayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function LocaleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  const language: Language = isLanguage(locale) ? locale : "th";
  setRequestLocale(language);
  const { demo, systems, copy } = messagesOf(language);
  return (
    <html lang={language}>
      <body>
        <NextIntlClientProvider
          locale={language}
          messages={{ demo, systems, copy }}
        >
          <LanguageFromLink />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
