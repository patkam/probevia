import {
  LanguageFromLink,
  languages,
  ThemeFromLink,
  ThemeScript,
} from "@probevia/ui";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { docsAddress } from "../../addresses";
import "../globals.css";

export const dynamicParams = false;

export const metadata: Metadata = { metadataBase: new URL(docsAddress) };

export const generateStaticParams = () =>
  languages.map((locale) => ({ locale }));

interface LayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function LocaleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        <LanguageFromLink />
        <ThemeFromLink />
        {children}
      </body>
    </html>
  );
}
