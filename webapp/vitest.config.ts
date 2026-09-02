import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // Pure-logic units only. Anything importing `server-only` or the Admin SDK
    // needs credentials and a network, which is an integration concern.
    include: ["src/**/__tests__/**/*.test.ts"],
    environment: "node",
  },
});
