import { defineConfig } from "vitest/config";
import path from "node:path";

// Runs against a dedicated saas_shop_platform_test database (see
// .env.test and package.json's test script) — never the dev DB. Every
// migration, including the RLS policies, is applied to it the same way as
// dev; see the "how to run tests" note in package.json's test script.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**"],
    setupFiles: ["./lib/__tests__/test-mocks.ts"],
    // Integration tests hit real Postgres transactions; running them one
    // file at a time avoids two test files racing on the same tables
    // (they share one database, unlike a typical mocked unit-test suite).
    fileParallelism: false,
  },
});
