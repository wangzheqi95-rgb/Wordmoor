import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts"],
    testTimeout: 30000,
    // Colyseus talks to process.send() when present (pm2); worker threads avoid clashing with vitest forks.
    pool: "threads",
  },
});
