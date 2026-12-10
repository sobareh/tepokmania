import { readFile } from "node:fs/promises";
import { createConnection, type Connection } from "mariadb";
import { databaseOptions, parseDatabaseAddress } from "@/lib/db/options";

export class DatabaseCommandError extends Error {}

export function confirmedTarget(address: string | undefined, expected: string | undefined, variable: string) {
  let target: ReturnType<typeof parseDatabaseAddress>;
  try {
    target = parseDatabaseAddress(address);
  } catch {
    throw new DatabaseCommandError(`Set ${variable} to a valid MySQL URL with credentials and a schema.`);
  }
  if (expected !== target.target) throw new DatabaseCommandError(`Explicit --target must match ${variable} (host:port/schema).`);
  if (["information_schema", "mysql", "performance_schema", "sys"].includes(target.database.toLowerCase())) {
    throw new DatabaseCommandError("Choose the dedicated Tepokmania schema.");
  }
  return target;
}

export async function operatorCa() {
  const path = process.env.MIGRATION_DB_CA_FILE;
  if (!path) throw new DatabaseCommandError("Set MIGRATION_DB_CA_FILE to the verified CA PEM file.");
  try {
    const pem = await readFile(path, "utf8");
    if (!pem.includes("-----BEGIN CERTIFICATE-----")) throw new Error();
    return { path, pem };
  } catch {
    throw new DatabaseCommandError("MIGRATION_DB_CA_FILE could not be read as a PEM certificate.");
  }
}

type IdentifiedTarget = ReturnType<typeof parseDatabaseAddress>;
type TlsConfig = Pick<Parameters<typeof databaseOptions>[1] & object, "caPem" | "caBase64">;

export async function withVerifiedDatabase<T>(
  target: IdentifiedTarget,
  ca: TlsConfig,
  check: (connection: Connection) => Promise<T>,
) {
  const connection = await createConnection({
    ...databaseOptions(target.url.toString(), { ...ca, requireTls: true, limit: 1 }),
    connectTimeout: 5000, socketTimeout: 10000,
  });
  try {
    const [identity]: { schemaName: string | null }[] = await connection.query("SELECT DATABASE() AS schemaName");
    if (identity?.schemaName !== target.database) throw new DatabaseCommandError("The server returned a different database identity.");
    const [tls]: { Value: string }[] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (!tls?.Value) throw new DatabaseCommandError("The connection did not negotiate TLS.");
    return await check(connection);
  } finally {
    await connection.end();
  }
}

export function databaseErrorMessage(error: unknown) {
  if (error instanceof DatabaseCommandError) return error.message;
  const raw = error instanceof Error && "code" in error ? error.code : undefined;
  const code = typeof raw === "string" && /^(?:ER_[A-Z0-9_]+|E[A-Z0-9_]+|P[0-9]{4})$/.test(raw) ? raw : undefined;
  return `Database check failed${code ? ` (${code})` : ""}. Verify the network, credentials, CA and certificate hostname.`;
}
