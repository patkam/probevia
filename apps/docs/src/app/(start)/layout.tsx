import { ThemeScript } from "@probevia/ui";
import type { ReactNode } from "react";
import "../globals.css";

export default function StartLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>{children}</body>
    </html>
  );
}
