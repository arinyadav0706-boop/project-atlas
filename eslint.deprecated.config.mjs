// `npm run lint:deprecated` (UPG-11): the normal config plus
// `@typescript-eslint/no-deprecated`, which needs type information.
//
// Kept out of eslint.config.mjs on purpose. Type-aware linting builds a full
// TypeScript program: `src` alone took 1 min 45 s (3.4 min of CPU) on the
// 8 GB dev Mac, and the whole repo more (UPG-11). That is too slow for every
// `npm run lint` and editor save, so it is a separate script; wiring it into CI is UPG-13.

import tseslint from "typescript-eslint";
import base from "./eslint.config.mjs";

export default tseslint.config(...base, {
  files: ["**/*.{ts,tsx,mts,cts}"],
  languageOptions: {
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
  rules: { "@typescript-eslint/no-deprecated": "error" },
});
