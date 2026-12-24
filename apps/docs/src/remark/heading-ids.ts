import type { Root } from "mdast";
import { visit } from "unist-util-visit";
import { slug } from "../slug";
import { textOf } from "../text-of";

export function headingIds() {
  return (tree: Root) => {
    visit(tree, "heading", (node) => {
      node.data = { ...node.data, hProperties: { id: slug(textOf(node)) } };
    });
  };
}
