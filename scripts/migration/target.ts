import type { Connection } from "mariadb";
import { DatabaseCommandError } from "../db-connection";

const writeColumns = {
  Player: ["id", "name", "normalizedName", "isActive", "createdAt", "updatedAt"],
  DepositTransaction: ["id", "playerId", "amount", "transactionDate", "idempotencyKey", "legacySourceKey", "createdAt", "updatedAt"],
  MabarSession: ["id", "sessionDate", "paymentMethod", "pricePerShuttle", "legacyReference", "createdAt", "updatedAt"],
  MabarDetail: ["id", "sessionId", "playerId", "quantity", "amount"],
  CashTransaction: ["id", "type", "category", "amount", "transactionDate", "description", "depositId", "sessionId", "legacySourceKey", "createdAt", "updatedAt"],
  AuditLog: ["id", "actor", "action", "entityType", "entityId", "metadata", "createdAt"],
  LegacyImportBatch: ["id", "sourceDigest", "approvalDigest", "totals", "createdAt"],
  LegacyImportRow: ["key", "batchId", "sheet", "rowNumber", "digest", "disposition", "entityType", "entityId"],
} as const;

const requiredTables = [...Object.keys(writeColumns), "IdempotencyRecord"];
const ledgerTables = requiredTables.filter((table) => table !== "LegacyImportBatch");
const quote = (value: string) => "\x60" + value + "\x60";

export async function verifyImportTarget(connection: Connection, approvedDigest?: string) {
  const tables: { name: string; engine: string | null }[] = await connection.query(
    "SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()",
  );
  const absent = requiredTables.filter((table) => !tables.some(({ name }) => name === table));
  if (absent.length) throw new DatabaseCommandError(`Required tables missing or not visible to the import account: ${absent.join(", ")}.`);
  if (requiredTables.some((table) => tables.find(({ name }) => name === table)?.engine !== "InnoDB")) {
    throw new DatabaseCommandError("The import tables must use InnoDB.");
  }
  for (const [table, names] of Object.entries(writeColumns)) {
    const columns = names.map(quote).join(", ");
    const identifier = quote(table);
    try {
      // MySQL checks effective privileges without executing the INSERT.
      await connection.query(`EXPLAIN INSERT INTO ${identifier} (${columns}) SELECT ${columns} FROM ${identifier} WHERE FALSE`);
    } catch (error) {
      const raw = error instanceof Error && "code" in error ? error.code : undefined;
      const code = typeof raw === "string" && /^ER_[A-Z0-9_]+$/.test(raw) ? ` (${raw})` : "";
      throw new DatabaseCommandError(`Unable to verify import columns and SELECT/INSERT privileges on ${table}${code}.`);
    }
  }

  await connection.query("START TRANSACTION READ ONLY");
  try {
    const counts: Record<string, string> = {};
    for (const table of ledgerTables) {
      try {
        const [row]: { rowCount: bigint | number | string }[] = await connection.query(`SELECT COUNT(*) AS rowCount FROM ${quote(table)}`);
        counts[table] = String(row.rowCount);
      } catch {
        throw new DatabaseCommandError(`The import account could not count rows in ${table}.`);
      }
    }
    const [batch]: { approvalDigest: string }[] = await connection.query("SELECT approvalDigest FROM LegacyImportBatch WHERE id = 1");
    const status = batch ? approvedDigest === batch.approvalDigest ? "matching-import" : "existing-import"
      : Object.values(counts).every((count) => count === "0") ? "empty" : "occupied";
    return { status, counts } as const;
  } finally {
    await connection.rollback();
  }
}
