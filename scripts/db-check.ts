import { parseArgs } from "node:util";
import { loadEnvironment } from "./environment.mjs";
import { confirmedTarget, databaseErrorMessage, DatabaseCommandError, withVerifiedDatabase } from "./db-connection";

async function main() {
  const { values } = parseArgs({ options: { target: { type: "string" } } });
  loadEnvironment("production");
  const target = confirmedTarget(process.env.DATABASE_URL, values.target, "DATABASE_URL");
  const caBase64 = process.env.DATABASE_CA_PEM_BASE64;
  if (!caBase64) throw new DatabaseCommandError("Set DATABASE_CA_PEM_BASE64 to the verified CA PEM encoded as Base64.");
  await withVerifiedDatabase(target, { caBase64 }, async () => {});
  console.log("Runtime connection verified. TLS and database identity match.");
}

main().catch((error: unknown) => {
  console.error(databaseErrorMessage(error));
  process.exitCode = 1;
});
