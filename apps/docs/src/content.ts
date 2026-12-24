import type { Locale } from "@probevia/ui/lib/locale";
import type { MDXContent } from "mdx/types";
import type { DocId } from "./pages";

type Loader = () => Promise<{ default: MDXContent }>;

export const content: Record<Locale, Record<DocId, Loader>> = {
  th: {
    "quick-start": () => import("../content/th/quick-start.mdx"),
    record: () => import("../content/th/record.mdx"),
    check: () => import("../content/th/check.mdx"),
    data: () => import("../content/th/data.mdx"),
    reuse: () => import("../content/th/reuse.mdx"),
    results: () => import("../content/th/results.mdx"),
    glossary: () => import("../content/th/glossary.mdx"),
    faq: () => import("../content/th/faq.mdx"),
    cli: () => import("../content/th/cli.mdx"),
    yaml: () => import("../content/th/yaml.mdx"),
    mcp: () => import("../content/th/mcp.mdx"),
    ci: () => import("../content/th/ci.mdx"),
  },
  en: {
    "quick-start": () => import("../content/en/quick-start.mdx"),
    record: () => import("../content/en/record.mdx"),
    check: () => import("../content/en/check.mdx"),
    data: () => import("../content/en/data.mdx"),
    reuse: () => import("../content/en/reuse.mdx"),
    results: () => import("../content/en/results.mdx"),
    glossary: () => import("../content/en/glossary.mdx"),
    faq: () => import("../content/en/faq.mdx"),
    cli: () => import("../content/en/cli.mdx"),
    yaml: () => import("../content/en/yaml.mdx"),
    mcp: () => import("../content/en/mcp.mdx"),
    ci: () => import("../content/en/ci.mdx"),
  },
};
