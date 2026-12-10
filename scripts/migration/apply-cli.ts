import { parseArgs } from "node:util";
import { databaseOptions } from "@/lib/db/options";
import { confirmedTarget, databaseErrorMessage, operatorCa, withVerifiedDatabase } from "../db-connection";
import { loadEnvironment } from "../environment.mjs";
import { ImportBlocked } from "./errors";
import { readPlan, safeImportMessage, sourceOptions } from "./input";
import { verifyImportTarget } from "./target";

async function main() {
  const { values } = parseArgs({ options: { ...sourceOptions, approve: { type: "string" }, target: { type: "string" } } });
  const { plan } = await readPlan(values);
  if (!plan.ready || values.approve !== plan.approvalDigest) throw new ImportBlocked("Apply requires an approved, blocker-free dry-run digest.");
  loadEnvironment("production");
  const target = confirmedTarget(process.env.MIGRATION_DATABASE_URL, values.target, "MIGRATION_DATABASE_URL");
  const ca = await operatorCa(target);
  const checked = await withVerifiedDatabase(target, ca, (connection) => verifyImportTarget(connection, values.approve));
  if (checked.status === "existing-import") throw new ImportBlocked("This ledger already has a different historical import.");
  if (checked.status === "occupied") throw new ImportBlocked("Initial historical import requires an empty ledger.");

  const { createDatabaseClient } = await import("@/lib/db/client");
  const { applyPlan } = await import("./apply");
  const client = createDatabaseClient(databaseOptions(target.url.toString(), ca), 1);
  try {
    const result = await applyPlan(client, plan, values.approve);
    console.log(result.replayed ? "Approved import already present and verified. No rows added." : "Approved historical import committed and verified.");
    console.log(JSON.stringify({ counts: { players: plan.players.length, deposits: plan.deposits.length,
      sessions: plan.sessions.length, details: plan.totals.mabarLines, provenance: plan.rows.length } }));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(safeImportMessage(error) ?? databaseErrorMessage(error));
  process.exitCode = 1;
});
