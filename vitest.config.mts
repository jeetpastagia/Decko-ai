import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" throws outside Next's server build; tests run server code directly.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url))
    }
  },
  test: {
    environment: "jsdom",
    // Whole-editor UI tests can take several seconds on a busy machine.
    testTimeout: 15000,
    // Run tests through `npm test` (scripts/vitest.mjs), not `npx vitest`, on Windows:
    // see the note in that file about lowercase drive letters.
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"]
  }
});
