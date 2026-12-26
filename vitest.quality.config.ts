import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Quality benchmark (v4 Sprint 17, ADR-041): runs bench/prompts.json through the
 * real AI pipeline. Not part of `npm test`; run with `npm run bench:quality`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url))
    }
  },
  test: {
    environment: "node",
    include: ["tests/quality/**/*.quality.ts"],
    testTimeout: 6 * 60 * 60 * 1000,
    reporters: ["default"]
  }
});
