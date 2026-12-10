export function parseDatabaseAddress(address: string | undefined) {
  if (!address || !URL.canParse(address)) throw new Error("MySQL URL is missing or invalid.");
  const url = new URL(address);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const database = url.pathname.slice(1);
  if (url.protocol !== "mysql:" || url.search || url.hash || !url.username || !url.password ||
      !/^[A-Za-z0-9_]{1,64}$/.test(database) || !host || Number(url.port) > 65535 || url.port === "0") {
    throw new Error("Use a MySQL URL with credentials, a schema and no query options.");
  }
  const port = Number(url.port || "3306");
  const loopback = ["127.0.0.1", "localhost", "::1"].includes(host);
  const endpoint = host.includes(":") ? `[${host}]` : host;
  return { url, host, port, database, loopback, target: `${endpoint}:${port}/${database}` };
}

export function databaseOptions(address: string | undefined, config: {
  caPem?: string;
  caBase64?: string;
  limit?: number;
  requireTls?: boolean;
} = {}) {
  const { url, host, port, database, loopback } = parseDatabaseAddress(address);
  if (config.caPem && config.caBase64) throw new Error("Configure a single MySQL CA source.");
  const ca = config.caPem ? config.caPem
    : config.caBase64 ? Buffer.from(config.caBase64, "base64").toString("utf8") : undefined;
  if (ca && !ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("Invalid MySQL CA certificate.");
  if ((!loopback || config.requireTls || config.caBase64 !== undefined) && !ca) {
    throw new Error("A verified MySQL CA is required.");
  }
  const connectionLimit = config.limit ?? 2;
  if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 10) throw new Error("MySQL connection limit must be between 1 and 10.");
  return {
    host, port, database, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    connectionLimit, timezone: "+00:00",
    ...(ca ? { ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2" as const } } : {}),
  };
}
