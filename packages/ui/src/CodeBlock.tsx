import type { ReactNode } from "react";
import { CopyButton } from "./CopyButton";
import type { Locale } from "./locale";
import { chromeText } from "./text";

export type CodeBlockProps = {
  code: string;
  locale: Locale;
  children?: ReactNode;
};

export function CodeBlock({ code, locale, children }: CodeBlockProps) {
  const text = chromeText[locale];
  return (
    <div className="copy">
      <pre>{children ?? <code>{code}</code>}</pre>
      <CopyButton text={code} label={text.copy} doneLabel={text.copied} />
    </div>
  );
}
