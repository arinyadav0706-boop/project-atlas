import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    // Component tests (React Testing Library) pick a DOM per file with
    // `// @vitest-environment happy-dom` (PERF-19).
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
