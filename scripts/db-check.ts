import { parseArgs } from "node:util";
import { databaseConnectionMode } from "@/lib/db/options";
import { loadEnvironment } from "./environment.mjs";
import { confirmedTarget, databaseErrorMessage, withVerifiedDatabase } from "./db-connection";

async function main() {
  const { values } = parseArgs({ options: { target: { type: "string" } } });
  loadEnvironment("production");
  const target = confirmedTarget(process.env.DATABASE_URL, values.target, "DATABASE_URL");
  await withVerifiedDatabase(target, { caBase64: process.env.DATABASE_CA_PEM_BASE64 }, async () => {});
  console.log(databaseConnectionMode(target) === "local"
    ? "Local loopback connection and database identity verified."
    : "Runtime connection verified. TLS and database identity match.");
}

main().catch((error: unknown) => {
  console.error(databaseErrorMessage(error));
  process.exitCode = 1;
});
