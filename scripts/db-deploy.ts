import { spawnSync } from "node:child_process";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { confirmedTarget, databaseErrorMessage, operatorCa, withVerifiedDatabase } from "./db-connection";
import { loadEnvironment } from "./environment.mjs";

async function main() {
  const { values } = parseArgs({ options: { target: { type: "string" } } });
  loadEnvironment("production");
  const target = confirmedTarget(process.env.MIGRATION_DDL_DATABASE_URL, values.target, "MIGRATION_DDL_DATABASE_URL");
  const ca = await operatorCa(target);
  await withVerifiedDatabase(target, ca, async () => {});
  if (ca) {
    target.url.searchParams.set("sslcert", await realpath(ca.path));
    target.url.searchParams.set("sslaccept", "strict");
  }

  const prisma = fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url));
  const result = spawnSync(process.execPath, [prisma, "migrate", "deploy"], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, TPK_VERIFIED_PRISMA_URL: target.url.toString() },
  });
  if (result.error || result.status !== 0) {
    const code = result.stderr?.toString().match(/\bP[0-9]{4}\b/)?.[0];
    console.error(`Prisma schema deployment failed${code ? ` (${code})` : ""}. Verify migration status and DDL permissions.`);
    process.exitCode = 1;
    return;
  }
  console.log("Prisma schema deployment completed for the approved target.");
}

main().catch((error: unknown) => {
  console.error(databaseErrorMessage(error));
  process.exitCode = 1;
});
