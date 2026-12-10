import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/db/route";
import { checkDatabaseHealth } from "@/lib/db/client";
import { databaseFailure } from "@/lib/db/diagnostics";

vi.mock("@/lib/db/client", () => ({ checkDatabaseHealth: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it.each([
  [{ code: "ENOTFOUND" }, "dns_failure"],
  [{ code: "ETIMEDOUT" }, "tcp_timeout"],
  [{ code: "ER_CONNECTION_TIMEOUT" }, "connection_timeout"],
  [{ code: "ER_GET_CONNECTION_TIMEOUT", cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } }, "tls_failure"],
  [{ code: "ER_ACCESS_DENIED_ERROR", message: "fixture-user" }, "authentication_failure"],
  [{ code: "P2037" }, "server_connection_limit"],
  [{ code: "P2010", meta: { code: "45028" } }, "pool_acquire_timeout"],
  [{ code: "P2028", meta: { error: "Unable to start a transaction in the given time." } }, "transaction_acquire_timeout"],
  [{ code: "P2028", message: "Query cannot be executed on an expired transaction." }, "transaction_execution_timeout"],
  [{ code: "P2010", meta: { code: "3024" } }, "query_timeout"],
  [{ message: "mysql://fixture-user:fixture-password@internal-host" }, "database_error"],
])("classifies database failures using safe categories (%#)", (error, category) => {
  expect(databaseFailure(error)).toBe(category);
});

it("protects the health check and returns only status and timings for authorized callers", async () => {
  const url = "http://127.0.0.1/api/health/db";
  const token = "b".repeat(64);
  const authorized = new Request(url, { headers: { Authorization: `Bearer ${token}` } });
  vi.stubEnv("DATABASE_HEALTH_TOKEN", "");
  expect((await GET(authorized)).status).toBe(404);
  vi.stubEnv("DATABASE_HEALTH_TOKEN", token);
  expect((await GET(new Request(url))).status).toBe(404);
  expect((await GET(new Request(url, { headers: { Authorization: `Bearer ${"a".repeat(64)}` } }))).status).toBe(404);
  expect(checkDatabaseHealth).not.toHaveBeenCalled();

  vi.mocked(checkDatabaseHealth).mockResolvedValueOnce({ ok: true, acquireMs: 3, queryMs: 1 })
    .mockResolvedValueOnce({ ok: false, category: "tls_failure", acquireMs: 15, queryMs: null });
  const success = await GET(authorized);
  expect(success.status).toBe(200);
  expect(success.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await success.json()).toEqual({ ok: true, acquireMs: 3, queryMs: 1 });
  const failure = await GET(authorized);
  expect(failure.status).toBe(503);
  expect(await failure.json()).toEqual({ ok: false, category: "tls_failure", acquireMs: 15, queryMs: null });
});
