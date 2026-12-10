export class DatabaseConfigurationError extends Error {}

export function parseDatabaseAddress(address: string | undefined) {
  if (!address || !URL.canParse(address)) throw new DatabaseConfigurationError("MySQL URL is missing or invalid.");
  const url = new URL(address);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const database = url.pathname.slice(1);
  if (url.protocol !== "mysql:" || url.search || url.hash || !url.username || !url.password ||
      !/^[A-Za-z0-9_]{1,64}$/.test(database) || !host || Number(url.port) > 65535 || url.port === "0") {
    throw new DatabaseConfigurationError("Use a MySQL URL with credentials, a schema and no query options.");
  }
  const port = Number(url.port || "3306");
  const loopback = host === "127.0.0.1" || host === "localhost";
  const endpoint = host.includes(":") ? `[${host}]` : host;
  return { url, host, port, database, loopback, target: `${endpoint}:${port}/${database}` };
}

export function databaseConnectionMode({ loopback }: Pick<ReturnType<typeof parseDatabaseAddress>, "loopback">) {
  const mode = process.env.DATABASE_CONNECTION_MODE ?? "tls";
  if (mode === "tls") return mode;
  if (mode !== "local") throw new DatabaseConfigurationError("Set DATABASE_CONNECTION_MODE to local or tls.");
  if (!loopback || process.env.VERCEL === "1") {
    throw new DatabaseConfigurationError("DATABASE_CONNECTION_MODE=local requires 127.0.0.1 or localhost outside Vercel.");
  }
  return mode;
}

export function databaseOptions(address: string | undefined, config: {
  caPem?: string;
  caBase64?: string;
  limit?: number;
} = {}) {
  const target = parseDatabaseAddress(address);
  const { url, host, port, database } = target;
  const mode = databaseConnectionMode(target);
  const connectionLimit = config.limit ?? 2;
  if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 10) throw new DatabaseConfigurationError("MySQL connection limit must be between 1 and 10.");
  const options = {
    port, database, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    connectionLimit, timezone: "+00:00",
  };
  if (mode === "local") {
    // Pin localhost to IPv4 loopback before allowing MySQL's local RSA password exchange.
    return { ...options, host: "127.0.0.1", allowPublicKeyRetrieval: true, ssl: undefined };
  }
  if (config.caPem && config.caBase64) throw new DatabaseConfigurationError("Configure a single MySQL CA source.");
  const ca = config.caPem ?? (config.caBase64 ? Buffer.from(config.caBase64, "base64").toString("utf8") : undefined);
  if (!ca) throw new DatabaseConfigurationError("TLS requires a verified MySQL CA. Set DATABASE_CA_PEM_BASE64 for the runtime connection.");
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new DatabaseConfigurationError("Invalid MySQL CA certificate.");
  return { ...options, host, ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2" as const } };
}
