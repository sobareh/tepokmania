import { DatabaseConfigurationError } from "./options";

export function databaseFailure(error: unknown, depth = 0): string {
  if (error instanceof DatabaseConfigurationError) return "configuration";
  if (!error || typeof error !== "object" || depth > 4) return "database_error";
  const failure = error as { code?: unknown; errorCode?: unknown; errno?: unknown; message?: unknown;
    cause?: unknown; errors?: unknown[]; meta?: { code?: unknown; error?: unknown } };
  const codes = [failure.code, failure.errorCode, failure.errno, failure.meta?.code].map(String);
  const has = (...known: string[]) => codes.some((code) => known.includes(code));
  for (const cause of [failure.cause, ...(Array.isArray(failure.errors) ? failure.errors.slice(0, 4) : [])]) {
    const category = databaseFailure(cause, depth + 1);
    if (category !== "database_error") return category;
  }
  if (has("ENOTFOUND", "EAI_AGAIN", "ENODATA")) return "dns_failure";
  if (has("ETIMEDOUT", "ESOCKETTIMEDOUT")) return "tcp_timeout";
  if (has("ER_CONNECTION_TIMEOUT", "45012")) return "connection_timeout";
  if (has("P1001", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH")) return "connection_unreachable";
  if (codes.some((code) => code.startsWith("ERR_TLS_") || code.startsWith("ERR_SSL_")) ||
      has("P1011", "ER_TLS_IDENTITY_ERROR", "ER_SERVER_SSL_DISABLED", "CERT_HAS_EXPIRED", "CERT_NOT_YET_VALID",
        "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY")) return "tls_failure";
  if (has("P1000", "ER_ACCESS_DENIED_ERROR", "1045", "ER_ACCESS_DENIED_NO_PASSWORD_ERROR", "1698")) return "authentication_failure";
  if (has("P1010", "ER_DBACCESS_DENIED_ERROR", "1044", "ER_TABLEACCESS_DENIED_ERROR", "1142")) return "permission_failure";
  if (has("P2037", "ER_CON_COUNT_ERROR", "ER_TOO_MANY_USER_CONNECTIONS", "ER_USER_LIMIT_REACHED", "1040", "1203", "1226")) return "server_connection_limit";
  if (has("P2024", "ER_GET_CONNECTION_TIMEOUT", "45028")) return "pool_acquire_timeout";
  if (has("P2028")) {
    const details = [failure.message, failure.meta?.error].filter((value): value is string => typeof value === "string").join(" ");
    if (details.includes("Unable to start a transaction in the given time")) return "transaction_acquire_timeout";
    if (details.includes("expired transaction")) return "transaction_execution_timeout";
    return "transaction_error";
  }
  if (has("ER_QUERY_TIMEOUT", "ER_STATEMENT_TIMEOUT", "3024", "1969")) return "query_timeout";
  if (has("ER_SOCKET_TIMEOUT", "45026")) return "socket_timeout";
  if (has("P1008")) return "database_timeout";
  return "database_error";
}

export function elapsedMs(start: number) {
  return Math.round(performance.now() - start);
}
