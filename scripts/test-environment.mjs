import { randomBytes, randomInt, scryptSync } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { localDatabaseUrl } from "./local-database.mjs";
import { loadEnvironment } from "./environment.mjs";

const suite = process.argv[2];
if (!["integration", "e2e", "pwa"].includes(suite)) throw new Error("Choose integration, e2e or pwa.");

loadEnvironment("test");
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL for the dedicated loopback MySQL test instance.");
const testPin = String(randomInt(100, 1000)).padStart(4, "0");
const salt = randomBytes(16);
const hash = scryptSync(testPin, salt, 32).toString("hex");
const env = {
  ...process.env,
  DATABASE_URL: localDatabaseUrl(process.env.TEST_DATABASE_URL, suite === "integration" ? "tepokmania_test" : "tepokmania_e2e"),
  DATABASE_CONNECTION_MODE: "local",
  DATABASE_CA_PEM_BASE64: "",
  DATABASE_CONNECTION_LIMIT: "5",
  TPK_VERIFIED_PRISMA_URL: "",
  APP_ORIGIN: suite === "pwa" ? "http://127.0.0.1:3103" : "http://127.0.0.1:3101",
  ADMIN_PIN_HASH: `scrypt:${salt.toString("hex")}:${hash}`,
  ADMIN_COOKIE_SECRET: randomBytes(32).toString("hex"),
  TEPOKMANIA_TEST_PIN: testPin,
  NEXT_TELEMETRY_DISABLED: "1",
  ...(suite === "pwa" && { TEPOKMANIA_E2E: "1", TEPOKMANIA_PWA_TEST: "1" }),
};

function run(path, ...args) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(path, import.meta.url)), ...args], { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("../node_modules/prisma/build/index.js", "migrate", "deploy");
if (suite === "integration") run("../node_modules/vitest/vitest.mjs", "run", "--project", suite);
else if (suite === "pwa") {
  run("../node_modules/next/dist/bin/next", "build");
  run("../node_modules/@playwright/test/cli.js", "test", "--config", "playwright.pwa.config.ts", ...process.argv.slice(3));
}
else run("../node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(3));
