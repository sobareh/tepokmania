import { defineConfig, devices } from "@playwright/test";
import { assertLoopbackTestDatabase } from "./scripts/local-database.mjs";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_e2e");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 12_000 },
  globalSetup: "./tests/e2e/setup.ts",
  use: { baseURL: "http://127.0.0.1:3101", trace: "off", acceptDownloads: true, actionTimeout: 12_000, ...devices["Desktop Chrome"] },
  webServer: {
    command: "pnpm exec next dev --hostname 127.0.0.1 --port 3101",
    env: { TEPOKMANIA_E2E: "1" },
    url: "http://127.0.0.1:3101",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
