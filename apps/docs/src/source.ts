import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "@probevia/ui/lib/locale";
import type { DocId } from "./pages";

export const contentFolder = join(process.cwd(), "content");

export function contentFile(locale: Locale, id: DocId): string {
  return `apps/docs/content/${locale}/${id}.mdx`;
}

export function readSource(locale: Locale, id: DocId, folder = contentFolder) {
  return readFileSync(join(folder, locale, `${id}.mdx`), "utf8");
}
