import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: "esm",
  clean: true,
  dts: {
    compilerOptions: {
      paths: {
        "@probevia/core/define-test": ["../core/src/define-test.ts"],
        "@probevia/schema": ["../schema/src/index.ts"],
      },
    },
  },
});
