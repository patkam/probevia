import mdx from "@mdx-js/rollup";
import remarkGfm from "remark-gfm";
import { defineConfig, mergeConfig } from "vitest/config";
import shared from "../../vitest.config.ts";

export default mergeConfig(
  shared,
  defineConfig({
    plugins: [{ enforce: "pre", ...mdx({ remarkPlugins: [remarkGfm] }) }],
  }),
);
