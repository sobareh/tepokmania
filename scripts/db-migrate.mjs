import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { localDatabaseUrl } from "./local-database.mjs";
import { loadEnvironment } from "./environment.mjs";

loadEnvironment("development");
const env = { ...process.env, DATABASE_URL: localDatabaseUrl(process.env.DATABASE_URL), TPK_VERIFIED_PRISMA_URL: "" };
const prisma = new URL("../node_modules/prisma/build/index.js", import.meta.url);
const result = spawnSync(process.execPath, [fileURLToPath(prisma), "migrate", "deploy"], { stdio: "inherit", env });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
