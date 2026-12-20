import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (Sprint 6). They run the real app in a real browser:
 * a production build with the offline "mock" AI and accounts switched off, so
 * they need no API keys, cost nothing and never touch your Supabase project.
 * Run with: npm run test:e2e
 */
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    acceptDownloads: true
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      NEXT_DIST_DIR: ".next-e2e",
      AI_PROVIDER: "mock",
      // Empty values win over .env.local: accounts off → "this browser only" mode.
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      GOOGLE_GENERATIVE_AI_API_KEY: "",
      // Tests never call Unsplash: photo slides fall back to text layouts.
      UNSPLASH_ACCESS_KEY: ""
    }
  }
});
