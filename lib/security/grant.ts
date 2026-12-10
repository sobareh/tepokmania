import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { AppError } from "@/lib/errors";

const slowHash = promisify(scrypt);
const lifetime = 30 * 60;
const purpose = "tepokmania-admin";

export function securityConfig() {
  const hash = /^scrypt:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(process.env.ADMIN_PIN_HASH ?? "");
  const secret = process.env.ADMIN_COOKIE_SECRET ?? "";
  if (!hash || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new AppError(503, "PIN_CONFIG", "Akses admin belum tersedia.");
  }
  return { salt: hash[1], hash: hash[2], secret: Buffer.from(secret, "hex") };
}

export async function hashPin(pin: string, salt: string) {
  return (await slowHash(pin, Buffer.from(salt, "hex"), 32) as Buffer).toString("hex");
}

export async function verifyPin(pin: string, config: ReturnType<typeof securityConfig>) {
  const check = await hashPin(pin, config.salt);
  return timingSafeEqual(Buffer.from(check, "hex"), Buffer.from(config.hash, "hex"));
}

function sign(text: string, secret: Buffer) {
  return createHmac("sha256", secret).update(text).digest();
}

export function createGrant(secret: Buffer, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    purpose, exp: Math.floor(now / 1000) + lifetime, nonce: randomBytes(16).toString("hex"),
  })).toString("base64url");
  return `${payload}.${sign(payload, secret).toString("base64url")}`;
}

export function checkGrant(token: string | undefined, secret: Buffer, now = Date.now()) {
  if (!token || token.length > 512 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [payload, signature] = token.split(".");
  const expected = sign(payload, secret);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(expected, actual) || actual.toString("base64url") !== signature) return false;
  try {
    const data: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data || typeof data !== "object" || !("purpose" in data) || !("exp" in data)) return false;
    const current = Math.floor(now / 1000);
    return data.purpose === purpose && typeof data.exp === "number" && Number.isInteger(data.exp)
      && data.exp > current && data.exp <= current + lifetime;
  } catch {
    return false;
  }
}

export function grantCookie() {
  const secure = process.env.NODE_ENV === "production";
  return {
    name: secure ? "__Host-tepokmania-admin" : "tepokmania-admin",
    options: { httpOnly: true, sameSite: "strict" as const, path: "/", secure, maxAge: lifetime },
  };
}
