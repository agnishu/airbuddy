import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  // Playwright fixtures call a function named `use`, which the React hooks rule mistakes for React's.
  { files: ["e2e/**"], rules: { "react-hooks/rules-of-hooks": "off" } },
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // End-to-end test output.
    "playwright-report/**",
    "test-results/**",
    // Copied third-party builds (barcode and PDF readers).
    "public/*.mjs",
  ]),
]);

export default eslintConfig;
