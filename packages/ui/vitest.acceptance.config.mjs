import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    fileParallelism: false,
    globalSetup: ["./tests/acceptance/support/setup.mjs"],
    include: ["tests/acceptance/acceptance.test.mjs"],
    pool: "forks",
    testTimeout: 120_000,
  },
});
