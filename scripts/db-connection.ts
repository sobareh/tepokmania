import { readFile } from "node:fs/promises";
import { createConnection, type Connection } from "mariadb";
import { databaseErrorCodes } from "@/lib/db/diagnostics";
import { databaseConnectionMode, DatabaseConfigurationError, databaseOptions, parseDatabaseAddress } from "@/lib/db/options";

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

type IdentifiedTarget = ReturnType<typeof parseDatabaseAddress>;
type TlsConfig = Pick<NonNullable<Parameters<typeof databaseOptions>[1]>, "caPem" | "caBase64">;

export async function operatorCa(target: IdentifiedTarget) {
  if (databaseConnectionMode(target) === "local") return undefined;
  const path = process.env.MIGRATION_DB_CA_FILE;
  if (!path) throw new DatabaseCommandError("Set MIGRATION_DB_CA_FILE to the verified CA PEM file.");
  try {
    const caPem = await readFile(path, "utf8");
    if (!caPem.includes("-----BEGIN CERTIFICATE-----")) throw new Error();
    return { path, caPem };
  } catch {
    throw new DatabaseCommandError("MIGRATION_DB_CA_FILE could not be read as a PEM certificate.");
  }
}

export async function withVerifiedDatabase<T>(
  target: IdentifiedTarget,
  ca: TlsConfig | undefined,
  check: (connection: Connection) => Promise<T>,
) {
  const options = databaseOptions(target.url.toString(), ca);
  const connection = await createConnection({ ...options, socketTimeout: 10_000 });
  try {
    const [identity]: { schemaName: string | null }[] = await connection.query("SELECT DATABASE() AS schemaName");
    if (identity?.schemaName !== target.database) throw new DatabaseCommandError("The server returned a different database identity.");
    if (options.ssl) {
      const [tls]: { Value: string }[] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
      if (!tls?.Value) throw new DatabaseCommandError("The connection did not negotiate TLS.");
    }
    return await check(connection);
  } finally {
    await connection.end();
  }
}

export function databaseErrorMessage(error: unknown) {
  if (error instanceof DatabaseCommandError || error instanceof DatabaseConfigurationError) return error.message;
  const codes = databaseErrorCodes(error);
  return `Database check failed${codes.length ? ` (${codes.join(" → ")})` : ""}. Verify the network, credentials, CA and certificate hostname.`;
}
