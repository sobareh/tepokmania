import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { db, observeDatabase } from "@/lib/db/client";
import { Prisma } from "@/lib/db/generated/client";
import { AppError } from "@/lib/errors";

export const WINDOW_MS = 15 * 60 * 1000;

export function clientIdentity(headers: Headers, origin: string) {
  const host = new URL(origin).hostname;
  if (["127.0.0.1", "localhost", "[::1]"].includes(host) && process.env.VERCEL !== "1") return "local-loopback";
  if (process.env.VERCEL === "1") {
    const ip = headers.get("x-vercel-forwarded-for")?.trim() ?? "";
    const version = isIP(ip);
    if (version === 4) return ip;
    if (version === 6) {
      const normalized = new URL(`http://[${ip}]`).hostname;
      if (!normalized.startsWith("[::ffff:")) return normalized;
      const [high, low] = normalized.slice(8, -1).split(":").map((part) => Number.parseInt(part, 16));
      if (Number.isFinite(high) && Number.isFinite(low)) return [high >> 8, high & 255, low >> 8, low & 255].join(".");
    }
  }
  throw new AppError(503, "CLIENT_ID_UNAVAILABLE", "Akses PIN belum tersedia.");
}

export function clientDigest(identity: string, secret: Buffer) {
  return createHmac("sha256", secret).update("pin-rate-limit:").update(identity).digest("hex");
}

export async function checkLimitedPin(clientKey: string, verify: () => Promise<boolean>) {
  return observeDatabase("pin_rate_limit", () => db().$transaction(async (tx) => {
    const lock = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM PinRateLimitLock WHERE id = 1 FOR UPDATE`;
    if (!lock.length) throw new AppError(503, "PIN_LIMIT_UNAVAILABLE", "Akses PIN belum tersedia.");
    const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT UTC_TIMESTAMP(3) AS now`;
    await tx.pinRateLimit.deleteMany({ where: { expiresAt: { lte: now } } });
    const rows = await tx.pinRateLimit.findMany({ orderBy: { expiresAt: "asc" }, select: { clientKey: true, expiresAt: true } });
    const own = rows.filter((row) => row.clientKey === clientKey);
    const blockedUntil = Math.max(
      rows.length >= 30 ? rows[rows.length - 30].expiresAt.getTime() : 0,
      own.length >= 5 ? own[own.length - 5].expiresAt.getTime() : 0,
    );
    if (blockedUntil > now.getTime()) {
      return { allowed: false, valid: false, retryAfter: Math.ceil((blockedUntil - now.getTime()) / 1000) };
    }
    const valid = await verify();
    if (!valid) {
      await tx.pinRateLimit.create({ data: { id: randomUUID(), clientKey, expiresAt: new Date(now.getTime() + WINDOW_MS) } });
    }
    return { allowed: true, valid };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 12_000 }));
}
