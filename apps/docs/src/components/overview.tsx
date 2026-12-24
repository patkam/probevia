import type { Language } from "@probevia/ui";
import { menuOf } from "../menu";
import { messagesOf } from "../messages";
import { DocsFrame } from "./docs-frame";

export function Overview({ language }: { language: Language }) {
  const { overview } = messagesOf(language);
  return (
    <DocsFrame language={language} path={`/${language}`}>
      <h1 className="text-[32px] md:text-[38px]">{overview.title}</h1>
      <p className="mt-2 max-w-[42em] text-[17px] text-muted-foreground">
        {overview.description}
      </p>
      {menuOf(language).map(({ name, title, links }) => (
        <section key={name} className="mt-9">
          <h2 className="text-2xl">{title}</h2>
          <p className="mt-1 text-muted-foreground">{overview[name]}</p>
          <ul className="mt-4 grid border-border border-t sm:grid-cols-2 sm:gap-x-8">
            {links.map(({ href, label, description }) => (
              <li key={href} className="border-border border-b">
                <a
                  href={href}
                  className="block py-3 no-underline hover:bg-muted"
                >
                  <span className="block font-medium text-accent-foreground">
                    {label}
                  </span>
                  <span className="block text-[15px] text-muted-foreground">
                    {description}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </DocsFrame>
  );
}
