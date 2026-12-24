import type { Language } from "@probevia/ui";
import type { ReactNode } from "react";
import { messagesOf } from "../messages";
import { describeIn, readReference } from "../reference/read";
import { slug } from "../slug";
import { Example } from "./example";

interface Row {
  name: string;
  type?: string;
  required?: boolean;
  description: string;
}

interface RowsProps {
  rows: readonly Row[];
  language: Language;
  anchors?: boolean;
}

function Rows({ rows, language, anchors }: RowsProps) {
  const { reference: text } = messagesOf(language);
  return (
    <dl className="mt-3 divide-y divide-border rounded border border-border">
      {rows.map(({ name, type, required, description }) => (
        <div
          key={name}
          id={anchors ? slug(name) : undefined}
          className="grid gap-x-4 px-4 py-2.5 target:bg-accent md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]"
        >
          <dt className="min-w-0">
            <code className="break-words">{name}</code>
            {required ? (
              <span className="ml-2 text-failed text-xs">{text.required}</span>
            ) : null}
          </dt>
          <dd className="min-w-0">
            {type ? (
              <code className="block break-words text-muted-foreground">
                {type}
              </code>
            ) : null}
            {describeIn(language, description)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Entry({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section>
      <h2 id={slug(name)}>
        <code>{name}</code>
      </h2>
      {children}
    </section>
  );
}

function Steps({ language }: { language: Language }) {
  const { steps } = readReference();
  return steps.map(({ kind, description, type, fields }) => (
    <Entry key={kind} name={kind}>
      <p>
        {describeIn(language, description)} (<code>{type}</code>)
      </p>
      {fields.length > 0 ? <Rows rows={fields} language={language} /> : null}
      <Example language={language} file={`tests/steps/${kind}.probe.yaml`} />
    </Entry>
  ));
}

function Commands({ language }: { language: Language }) {
  const { reference: text } = messagesOf(language);
  return readReference().commands.map((command) => (
    <Entry key={command.name} name={command.name}>
      <p>{describeIn(language, command.description)}</p>
      <p className="mt-2 overflow-x-auto rounded bg-code px-4 py-2.5 font-mono text-[13.5px]">
        {command.usage}
      </p>
      <Rows
        language={language}
        rows={command.options.map(({ flags, description, choices }) => ({
          name: flags,
          description,
          ...(choices.length > 0
            ? { type: `${text.choices} ${choices.join(", ")}` }
            : {}),
        }))}
      />
    </Entry>
  ));
}

function Tools({ language }: { language: Language }) {
  return readReference().tools.map(({ name, description, fields }) => (
    <Entry key={name} name={name}>
      <p>{describeIn(language, description)}</p>
      {fields.length > 0 ? <Rows rows={fields} language={language} /> : null}
    </Entry>
  ));
}

const lists = { steps: Steps, commands: Commands, tools: Tools };
const tables = ["test", "extras", "locator", "config"] as const;

export type ReferencePart = keyof typeof lists | (typeof tables)[number];

export function ReferencePart({
  part,
  language,
}: {
  part: ReferencePart;
  language: Language;
}) {
  if (part in lists) {
    const List = lists[part as keyof typeof lists];
    return <List language={language} />;
  }
  const rows = readReference()[part as (typeof tables)[number]];
  return <Rows rows={rows} language={language} anchors={part === "config"} />;
}
