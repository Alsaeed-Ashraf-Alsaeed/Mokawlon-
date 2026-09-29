import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Pure-logic units only. Anything importing `server-only` or the Admin SDK
    // needs credentials and a network, which is an integration concern.
    include: ["src/**/__tests__/**/*.test.ts"],
    environment: "node",
    // Time allowed per test and per hook. The 5 s default measures the machine, not the code: at a
    // load average of 125 (29 Sep) one test's first dynamic import ran past it, and the pre-push
    // hook refused a push that changed nothing in webapp/. No test here asserts speed, so a longer
    // limit weakens no assertion; a test that truly hangs now fails at 30 s instead of 5 s.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
