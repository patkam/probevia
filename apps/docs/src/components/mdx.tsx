import type { MDXComponents } from "mdx/types";
import {
  Faq,
  Figure,
  Note,
  Pre,
  Step,
  Steps,
  Table,
  Term,
  Terms,
  Tip,
  WebLink,
} from "./mdx-parts";

export { DocLocale, textOf } from "./mdx-parts";

export const mdxComponents: MDXComponents = {
  pre: Pre,
  table: Table,
  Steps,
  Step,
  Figure,
  Tip,
  Note,
  Faq,
  Terms,
  Term,
  WebLink,
};
