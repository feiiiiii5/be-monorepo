import { defineConfig } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import vitest from "ultracite/oxlint/vitest";

const REPOS_IMPORT = {
  regex: "(^|/)repos/",
  message:
    "repos/ is read-only reference source. Import the normal package dependency.",
};

const PARENT_IMPORT = {
  regex: "^\\.\\./.*\\.ts$",
  message: "Import across folders through the #* subpath import (ADR-0003).",
};

const TIME_AND_RANDOMNESS_READS = [
  ["Date", "now", "Read the time through `Clock` or `DateTime` from Effect."],
  ["Math", "random", "Read random values through `Random` from Effect."],
  [
    "crypto",
    "randomUUID",
    "Read IDs through `SecureRandom` from `effect/crypto`.",
  ],
  [
    "crypto",
    "getRandomValues",
    "Read random bytes through `SecureRandom` from `effect/crypto`.",
  ],
  [
    "crypto",
    "randomBytes",
    "Read random bytes through `SecureRandom` from `effect/crypto`.",
  ],
].map(([object, property, message]) => ({ object, property, message }));

export default defineConfig({
  extends: [core, antiSlop, vitest],
  jsPlugins: [
    "./tools/lint/no-comments.ts",
    "./tools/lint/effect-tests.ts",
    {
      name: "anti-slop-effect",
      specifier: "./tools/lint/anti-slop-effect/index.ts",
    },
    { name: "landmines", specifier: "./tools/lint/landmines/index.ts" },
    { name: "interfere", specifier: "@interfere/landmines" },
    { name: "io-boundary", specifier: "./tools/lint/io-boundary/index.ts" },
  ],
  options: {
    typeAware: true,
    typeCheck: true,
  },
  rules: {
    "comments/no-comments": "error",
    "comments/directive-reason": "error",
    "effect-tests/no-manual-effect-runtime-in-tests": "error",
    "anti-slop-effect/bounded-owned-concurrency": "error",
    "anti-slop-effect/bounded-retry": "error",
    "anti-slop-effect/no-array-method-this-argument": "error",
    "anti-slop-effect/no-defect-swallowing": [
      "error",
      {
        allow: [
          "apps/effect/src/server/error.ts",
          "apps/effect/src/features/health/service.ts",
        ],
      },
    ],
    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-manual-tagged-type": "error",
    "anti-slop-effect/no-service-constructor-imports": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop-effect/prefer-tagged-error-handling": "error",
    "anti-slop-effect/provide-layers-at-composition": "error",
    "anti-slop-effect/require-cause-when-narrowing": "error",
    "anti-slop-effect/require-operation-span": "error",
    "anti-slop-effect/resolve-dependencies-at-construction": "error",
    "anti-slop-effect/yield-in-call-argument": "error",
    "landmines/no-fixed-sleep": "error",
    "landmines/no-flake-masking": "error",
    "landmines/no-flake-masking-timeout": ["warn", { check: "timeout" }],
    "landmines/no-test-doubles": "warn",
    "landmines/no-unsignaled-poll": "error",
    "interfere/no-cold-import-in-test": "error",
    "interfere/no-conditional-expect": "error",
    "interfere/no-elapsed-time-bound": "error",
    "interfere/no-imported-mutation": "error",
    "interfere/no-parameter-branch": "error",
    "interfere/no-shared-signal": "error",
    "interfere/no-silent-catch": "error",
    "io-boundary/decode-all-errors": [
      "error",
      {
        decodeFiles: [
          "apps/hono/src/shared/constants/env.ts",
          "apps/effect/src/shared/config.ts",
          "scripts/**",
        ],
      },
    ],
    "io-boundary/no-ambient-env": [
      "error",
      {
        allow: [
          "apps/hono/src/shared/constants/env.ts",
          "apps/effect/src/shared/config.ts",
          "scripts/**",
          "packages/load/src/app/run.ts",
          "**/*.config.ts",
          "**/*.config.mjs",
          "vitest.property.ts",
        ],
      },
    ],
    "io-boundary/require-query-limit": "error",
    "io-boundary/validated-http-response": "error",
    "no-restricted-imports": [
      "error",
      {
        patterns: [REPOS_IMPORT],
      },
    ],
    "typescript/no-floating-promises": "error",
    "typescript/return-await": ["error", "in-try-catch"],
    "eslint/require-await": "off",
    "sort-keys": "off",
    "no-inline-comments": "off",
    "unicorn/no-array-reduce": "off",
    "unicorn/no-array-method-this-argument": "off",
    "promise/prefer-await-to-callbacks": "off",
  },
  overrides: [
    {
      files: ["**/*.test.ts", "**/*.test.tsx", "apps/*/tests/**"],
      rules: {
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-enum-assignment": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
        "typescript/no-unsafe-type-assertion": "off",
        "typescript/prefer-promise-reject-errors": "off",
        "typescript/unbound-method": "off",
        "eslint/prefer-promise-reject-errors": "off",
        "unicorn/no-useless-promise-resolve-reject": "off",
        "io-boundary/validated-http-response": "off",
        "anti-slop-effect/no-defect-swallowing": "off",
      },
    },
    {
      files: ["stryker.config.mjs"],
      rules: {
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-type-assertion": "off",
      },
    },
    {
      files: ["**/*.test.ts", "**/*.test.tsx", "apps/*/tests/**"],
      rules: {
        "anti-slop/no-chained-type-assertions": "off",
        "anti-slop/no-unknown-parameters": "off",
        "anti-slop/no-unsafe-dictionary-type": "off",
        "anti-slop/require-safety-comment-for-type-assertion": "off",
      },
    },
    {
      files: ["packages/load/**"],
      rules: {
        "typescript/no-unsafe-class-instance-assignment": "off",
      },
    },
    {
      files: ["apps/effect/**"],
      rules: {
        "anti-slop-effect/require-scoped-resource": "error",
        "effect-tests/supply-services-through-layers": "error",
        "landmines/no-test-doubles": "error",
        "anti-slop-effect/no-current-date": "error",
        "anti-slop-effect/prefer-record-functions": "error",
        "no-restricted-properties": ["error", ...TIME_AND_RANDOMNESS_READS],
        "no-redeclare": "off",
        "typescript/no-empty-interface": "off",
        "typescript/no-empty-object-type": "off",
        "unicorn/throw-new-error": "off",
      },
    },
    {
      files: ["apps/*/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          { patterns: [PARENT_IMPORT, REPOS_IMPORT] },
        ],
      },
    },
    {
      files: ["apps/effect/src/features/*/api.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "effect",
                importNames: ["Config"],
                message:
                  "API annotations use no runtime Config (apps/effect/docs/http-api.md).",
              },
            ],
            patterns: [
              PARENT_IMPORT,
              REPOS_IMPORT,
              {
                regex: "^(#server/|\\./service\\.ts$|@effect/platform-)",
                message:
                  "A feature api.ts declares the contract only. Put handlers in src/app and services in service.ts (ADR-0006).",
              },
            ],
          },
        ],
      },
    },
    {
      files: [
        "tools/lint/anti-slop-effect/**",
        "tools/lint/io-boundary/**",
        "tools/lint/landmines/**",
      ],
      rules: {
        "anti-slop/no-runtime-typeof": "off",
        "anti-slop/require-readable-spacing": "off",
        "import/consistent-type-specifier-style": "off",
        "anti-slop-effect/no-service-constructor-imports": "off",
        "eslint/complexity": "off",
        "eslint/func-style": "off",
        "eslint/no-nested-ternary": "off",
        "eslint/no-use-before-define": "off",
        "eslint/no-useless-return": "off",
        "eslint/prefer-destructuring": "off",
        "typescript/consistent-return": "off",
        "typescript/strict-boolean-expressions": "off",
        "unicorn/consistent-function-scoping": "off",
        "unicorn/no-lonely-if": "off",
        "unicorn/prefer-array-index-of": "off",
      },
    },
  ],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "**/.agents",
    "**/.claude",
    "**/.cursor",
    "**/.repos",
    "**/repos",
    "docs/**",
    "apps/*/docs/**",
    "apps/hono/src/server/db/migrations/**",
  ],
});
