import { parseArgs } from "node:util";
import { createDatabaseClient } from "@/lib/db/client";
import { databaseConnectionMode, databaseOptions } from "@/lib/db/options";
import { confirmedTarget, databaseErrorMessage, withVerifiedDatabase } from "../db-connection";
import { loadEnvironment } from "../environment.mjs";
import { applyBalanceAdjustments, balanceReviewSchema } from "./balance-adjustments";
import { ImportBlocked } from "./errors";
import { readBounded } from "./source";

async function main() {
  const { values } = parseArgs({ options: { input: { type: "string" }, target: { type: "string" }, apply: { type: "boolean" } } });
  if (!values.apply || !values.input) throw new ImportBlocked("Provide --apply, --input and --target after backing up the local database.");
  const review = balanceReviewSchema.safeParse(JSON.parse((await readBounded(values.input)).toString("utf8")));
  if (!review.success) throw new ImportBlocked("Invalid balance review. Check the audit ID, digest, date and signed rupiah targets.");
  loadEnvironment("development");
  const target = confirmedTarget(process.env.DATABASE_URL, values.target, "DATABASE_URL");
  if (databaseConnectionMode(target) !== "local") throw new ImportBlocked("Balance adjustments require explicit local loopback mode.");
  await withVerifiedDatabase(target, undefined, async () => {});
  const client = createDatabaseClient(databaseOptions(target.url.toString()), 1);
  try {
    console.log(JSON.stringify(await applyBalanceAdjustments(client, review.data), null, 2));
  } finally {
    await client.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof ImportBlocked ? error.message : databaseErrorMessage(error));
  process.exitCode = 1;
});
