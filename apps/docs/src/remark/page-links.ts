import type { Language } from "@probevia/ui";
import type { Root } from "mdast";
import { visit } from "unist-util-visit";
import { webLink } from "../addresses";
import { isPage } from "../pages";

export function hrefOf(url: string, language: Language): string {
  if (/^(https?:|#|\/)/.test(url)) return url;
  if (url.startsWith("web:")) {
    return webLink(language, `/${url.slice("web:".length)}`);
  }
  const [page = "", anchor] = url.split("#");
  if (page !== "practice" && !isPage(page)) {
    throw new Error(`ไม่มีหน้า "${page}" ที่ลิงก์ไป`);
  }
  return `/${language}/${page}${anchor === undefined ? "" : `#${anchor}`}`;
}

export function pageLinks({ language }: { language: Language }) {
  return (tree: Root) => {
    visit(tree, "link", (node) => {
      node.url = hrefOf(node.url, language);
    });
  };
}
