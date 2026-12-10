import { defineConfig, devices } from "@playwright/test";
import { assertLoopbackTestDatabase } from "./scripts/local-database.mjs";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_e2e");

export default defineConfig({
  testDir: "./tests/pwa",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  globalSetup: "./tests/e2e/setup.ts",
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3103", serviceWorkers: "allow" },
  webServer: {
    command: "pnpm exec next start --hostname 127.0.0.1 --port 3103",
    url: "http://127.0.0.1:3103", reuseExistingServer: false, timeout: 75_000,
  },
});
