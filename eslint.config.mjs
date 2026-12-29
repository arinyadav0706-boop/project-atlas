// ESLint 9 flat config (ADR-0039).
//
// Replaces `.eslintrc.json`: `eslint-config-next@16` requires ESLint 9, and
// ESLint 9 dropped eslintrc. `eslint-config-next` now ships flat configs
// directly, so no `FlatCompat` shim is needed.
//
// The architecture rules below are the point of this file. Everything else is
// stock; the `no-restricted-imports` block is how ADR-0004's portability and
// the Feature Architecture's repository boundary stop being conventions people
// remember and start being errors people cannot merge.

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  {
    // Flat config has no implicit ignores beyond node_modules, so the build
    // output has to be named or every generated chunk gets linted.
    ignores: [
      "**/node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "src/generated/**",
      // Design references (Stitch exports), never shipped.
      "docs/**",
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...nextCoreWebVitals,
  ...nextTypeScript,

  {
    rules: {
      // Strict TypeScript, no `any` (CLAUDE.md rule 6).
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],

      // Two React Compiler advisory rules that arrived with Next 16. They
      // were warnings through the upgrade (ADR-0039) and are errors again
      // since UPG-1 went through every site: state derived or reset in an
      // effect now happens during render, and what is left is suppressed one
      // line at a time with the reason beside it — fetches from the server,
      // a hydration-safe read of the DOM, and react-hook-form `register()`
      // options that only read a ref when the input fires. A new suppression
      // has to say which of those it is, or why it is something else.
      "react-hooks/refs": "error",
      "react-hooks/set-state-in-effect": "error",

      // Feature Architecture §4 + ADR-0036, enforced rather than remembered.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@prisma/client",
              message:
                "Import Prisma only inside *.repository.ts files (see docs/01_Architecture/02_Feature_Architecture.md).",
            },
            {
              name: "echarts",
              message:
                "Import ECharts only inside src/shared/components/charts/echarts-core.ts (ADR-0036). A direct import pulls the whole library into the bundle.",
            },
          ],
          patterns: [
            {
              group: ["echarts/*"],
              message:
                "Import ECharts only inside src/shared/components/charts/echarts-core.ts (ADR-0036).",
            },
          ],
        },
      ],
    },
  },

  // The repository layer is the one place Prisma belongs, plus the seed, the
  // client singleton itself, and the e2e helper that clears the local rate-limit
  // rows (test setup, never shipped).
  {
    files: [
      "**/*.repository.ts",
      "prisma/seed.ts",
      "prisma/verus/*.ts",
      "src/shared/lib/db.ts",
      "e2e/support/rate-limits.ts",
    ],
    rules: { "no-restricted-imports": "off" },
  },

  // The single module allowed to pull ECharts in.
  {
    files: ["src/shared/components/charts/echarts-core.ts"],
    rules: { "no-restricted-imports": "off" },
  },

  // Prettier last, so formatting rules from the presets above are switched off
  // rather than fighting the formatter.
  prettier,
);
