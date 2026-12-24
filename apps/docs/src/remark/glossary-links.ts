import type { Language } from "@probevia/ui";
import type { Link, PhrasingContent, Root, Text } from "mdast";
import { SKIP, visit } from "unist-util-visit";
import { type Term, termsOf } from "../glossary";

const skipped = new Set([
  "link",
  "heading",
  "strong",
  "inlineCode",
  "code",
  "yaml",
]);

const escapeWord = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function termPattern(terms: readonly Term[]): RegExp {
  const words = terms
    .flatMap((term) => term.words)
    .sort((a, b) => b.length - a.length)
    .map((word) =>
      /^[\w ]+$/.test(word)
        ? `(?<![\\w-])${escapeWord(word)}(?![\\w-])`
        : escapeWord(word),
    );
  return new RegExp(words.join("|"), "gi");
}

export function glossaryLinks({ language }: { language: Language }) {
  const terms = termsOf(language);
  const pattern = termPattern(terms);
  const idOf = new Map(
    terms.flatMap(({ id, words }) =>
      words.map((word) => [word.toLowerCase(), id] as const),
    ),
  );

  const split = ({ value }: Text): PhrasingContent[] => {
    const parts: PhrasingContent[] = [];
    let end = 0;
    for (const match of value.matchAll(pattern)) {
      const [word] = match;
      if (match.index > end) {
        parts.push({ type: "text", value: value.slice(end, match.index) });
      }
      const link: Link = {
        type: "link",
        url: `glossary#${idOf.get(word.toLowerCase())}`,
        data: { hProperties: { "data-term": "" } },
        children: [{ type: "text", value: word }],
      };
      parts.push(link);
      end = match.index + word.length;
    }
    if (end < value.length)
      parts.push({ type: "text", value: value.slice(end) });
    return parts;
  };

  return (tree: Root) => {
    visit(tree, (node, index, parent) => {
      if (skipped.has(node.type)) return SKIP;
      if (node.type !== "text" || !parent || index === undefined) return;
      const parts = split(node);
      parent.children.splice(index, 1, ...(parts as typeof parent.children));
      return [SKIP, index + parts.length];
    });
  };
}
