import type { Nodes } from "mdast";

const inline = new Set(["text", "inlineCode", "link", "strong", "emphasis"]);

export function textOf(node: Nodes): string {
  if ("value" in node) {
    return node.type === "text" ||
      node.type === "inlineCode" ||
      node.type === "code"
      ? node.value
      : "";
  }
  if (!("children" in node)) return "";
  return node.children
    .map((child) =>
      inline.has(child.type) ? textOf(child) : ` ${textOf(child)} `,
    )
    .join("");
}
