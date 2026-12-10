const knownCode = /^(?:P\d{4}|\d{4,5}|ER_[A-Z0-9_]+|ERR_(?:TLS|SSL)_[A-Z0-9_]+|EAI_AGAIN|ENOTFOUND|ENODATA|ETIMEDOUT|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|EPIPE|EPROTO|CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT(?:_LOCALLY)?)$/;

export function databaseErrorCodes(error: unknown, depth = 0): string[] {
  if (!error || typeof error !== "object" || depth >= 6) return [];
  const { code, errorCode, errno, cause, errors, meta } = error as {
    code?: unknown; errorCode?: unknown; errno?: unknown; cause?: unknown; errors?: unknown;
    meta?: { code?: unknown; driverAdapterError?: unknown };
  };
  const codes = [code, errorCode, errno, meta?.code].flatMap((value) => {
    const text = typeof value === "number" || typeof value === "string" ? String(value) : "";
    return text.length <= 64 && knownCode.test(text) ? [text] : [];
  });
  const nested = [cause, meta?.driverAdapterError, ...(Array.isArray(errors) ? errors.slice(0, 4) : [])];
  return [...new Set([...codes, ...nested.flatMap((next) => databaseErrorCodes(next, depth + 1))])];
}
