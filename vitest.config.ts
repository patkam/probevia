import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    testTimeout: 15_000,
    hookTimeout: 30_000,
    server: {
      deps: {
        external: [
          /\/native-import\.ts$/,
          /\/packages\/(core|reporter)\/dist\//,
        ],
      },
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.{ts,tsx}", "src/ui/main.tsx"],
      reporter: ["text", "lcov"],
      thresholds: { lines: 95, functions: 95, statements: 95, branches: 90 },
    },
  },
});
