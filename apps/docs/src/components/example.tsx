import { CodeBlock, type Language } from "@probevia/ui";
import { readExample } from "../content";
import { messagesOf } from "../messages";

interface ExampleProps {
  language: Language;
  file: string;
  from?: string;
}

export function Example({ language, file, from }: ExampleProps) {
  const { copy } = messagesOf(language);
  return (
    <CodeBlock
      code={readExample(from ?? `guide/${language}/${file}`)}
      title={file}
      copyLabel={copy.copy}
      copiedLabel={copy.copied}
      className="mt-4"
    />
  );
}
