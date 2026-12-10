import { parseArgs } from "node:util";
import { confirmedTarget, databaseErrorMessage, DatabaseCommandError, operatorCa, withVerifiedDatabase } from "../db-connection";
import { loadEnvironment } from "../environment.mjs";
import { verifyImportTarget } from "./target";

async function main() {
  const { values } = parseArgs({ options: { target: { type: "string" }, approve: { type: "string" } } });
  if (values.approve !== undefined && !/^[0-9a-f]{64}$/.test(values.approve)) throw new DatabaseCommandError("--approve requires a SHA-256 reconciliation digest.");
  loadEnvironment("production");
  const target = confirmedTarget(process.env.MIGRATION_DATABASE_URL, values.target, "MIGRATION_DATABASE_URL");
  const ca = await operatorCa(target);
  const result = await withVerifiedDatabase(target, ca, (connection) => verifyImportTarget(connection, values.approve));
  console.log(JSON.stringify({ tls: ca ? "verified" : "disabled", ...result }));
  if (result.status === "occupied" || result.status === "existing-import") process.exitCode = 2;
}

main().catch((error: unknown) => {
  console.error(databaseErrorMessage(error));
  process.exitCode = 1;
});
