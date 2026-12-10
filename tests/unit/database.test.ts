import { afterEach, expect, it, vi } from "vitest";
import { databaseOptions } from "@/lib/db/options";
import { databaseErrorCodes } from "@/lib/db/diagnostics";
import { confirmedTarget } from "../../scripts/db-connection";

const address = (host: string) => `mysql://fixture:placeholder@${host}:3307/tepokmania`;

afterEach(() => vi.unstubAllEnvs());

it("pins explicitly local MySQL connections to IPv4 loopback without requiring a CA", () => {
  vi.stubEnv("DATABASE_CONNECTION_MODE", "local");
  vi.stubEnv("VERCEL", undefined);
  for (const host of ["127.0.0.1", "localhost"]) {
    const options = databaseOptions(address(host));
    expect(options).toMatchObject({ host: "127.0.0.1", allowPublicKeyRetrieval: true });
    expect(options.ssl).toBeUndefined();
    expect(confirmedTarget(address(host), `${host}:3307/tepokmania`, "DATABASE_URL").database).toBe("tepokmania");
  }
  expect(() => confirmedTarget(address("127.0.0.1"), "127.0.0.1:3307/other", "DATABASE_URL")).toThrow("Explicit --target");
});

it("rejects local mode on other hosts and on Vercel", () => {
  vi.stubEnv("DATABASE_CONNECTION_MODE", "local");
  vi.stubEnv("VERCEL", undefined);
  for (const host of ["mysql.example.net", "localhost.example.net", "[::1]"]) {
    expect(() => databaseOptions(address(host))).toThrow("requires 127.0.0.1 or localhost");
  }
  vi.stubEnv("VERCEL", "1");
  expect(() => databaseOptions(address("127.0.0.1"))).toThrow("outside Vercel");
});

it("defaults to verified TLS even on loopback and rejects invalid mode or CA configuration", () => {
  vi.stubEnv("DATABASE_CONNECTION_MODE", undefined);
  expect(() => databaseOptions(address("localhost"))).toThrow("requires a verified MySQL CA");
  expect(() => databaseOptions(address("mysql.example.net"), { caBase64: "invalid" })).toThrow("Invalid MySQL CA");
  const ca = "-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----";
  const options = databaseOptions(address("mysql.example.net"), { caPem: ca });
  expect(options).toMatchObject({ host: "mysql.example.net", ssl: { ca, rejectUnauthorized: true, minVersion: "TLSv1.2", servername: "mysql.example.net" } });
  expect(options).not.toHaveProperty("allowPublicKeyRetrieval");
  vi.stubEnv("DATABASE_CONNECTION_MODE", "invalid");
  expect(() => databaseOptions(address("localhost"))).toThrow("Set DATABASE_CONNECTION_MODE to local or tls");
});

it("keeps sanitized pool and root codes while dropping connection strings, SQL, and error messages", () => {
  const cause = new AggregateError([
    { code: "ECONNREFUSED", address: "private.example.net" },
    { code: "ERR_TLS_CERT_ALTNAME_INVALID", message: "mysql://runtime:password@internal-host" },
  ]);
  const driver = { code: "ER_GET_CONNECTION_TIMEOUT", errno: 45028, sql: "SELECT 'private'", cause: { cause } };
  const prisma = { code: "P2039", meta: { driverAdapterError: { cause: driver } } };
  expect(databaseErrorCodes(prisma)).toEqual(["P2039", "ER_GET_CONNECTION_TIMEOUT", "45028", "ECONNREFUSED", "ERR_TLS_CERT_ALTNAME_INVALID"]);
});
