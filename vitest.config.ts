import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    // Component tests (*.test.tsx) opt into a DOM per file with a
    // `@vitest-environment jsdom` docblock; everything else stays on node.
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // Integration tests need a real Postgres and run via their own config
    // (vitest.integration.config.ts) — keep them out of the default unit run.
    exclude: ["**/node_modules/**", "src/**/*.integration.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
