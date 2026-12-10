import { randomBytes, randomInt } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { arrearsLayout, wrapName } from "@/lib/arrears-image";
import { dateKey, money, normalizeName, parseDate, todayJakarta } from "@/lib/format";
import { checkGrant, createGrant, grantCookie, hashPin, securityConfig, verifyPin } from "@/lib/security/grant";
import { clientIdentity } from "@/lib/security/limiter";
import { sameOrigin } from "@/lib/security/request";
import { depositSchema, expenseSchema, mabarSchema, pinSchema } from "@/lib/validation";

const key = "31111111-1111-4111-8111-111111111111";
const id = "a2222222-2222-4222-8222-222222222222";
const date = "2026-12-09";

describe("calendar and currency", () => {
  it("rolls into the next Jakarta day exactly at 17:00 UTC", () => {
    expect(todayJakarta(new Date("2026-12-08T16:59:59Z"))).toBe("2026-12-08");
    expect(todayJakarta(new Date("2026-12-08T17:00:00Z"))).toBe(date);
    expect(dateKey(parseDate(date)!)).toBe(date);
  });
  it("rejects rolled, malformed, and out-of-range dates", () => {
    for (const invalid of ["2026-02-29", "2026-04-31", "2026-2-01", "0001-01-01", "2026-12-09T00:00:00Z"]) {
      expect(parseDate(invalid)).toBeNull();
    }
    expect(dateKey(parseDate("2028-02-29")!)).toBe("2028-02-29");
  });
  it("formats signed whole rupiah and normalizes names", () => {
    expect(money(-86500n)).toBe("−Rp 86.500");
    expect(money("9007199254740993123")).toBe("Rp 9.007.199.254.740.993.123");
    expect(normalizeName("  E\u0301KA ")).toBe("éka");
  });
});

describe("transaction validation", () => {
  it("requires positive bounded digit strings and an explicit player mode", () => {
    const valid = { date, key, amount: "100000", player: { kind: "new", name: "  Pemain A  " } };
    expect(depositSchema.parse(valid).player).toEqual({ kind: "new", name: "Pemain A" });
    for (const amount of [0, "0", "-1", "10.5", "1e5", "１００", "100000001", "123 "]) {
      expect(depositSchema.safeParse({ ...valid, amount }).success).toBe(false);
    }
    expect(depositSchema.safeParse({ ...valid, player: { kind: "existing", id, name: "A" } }).success).toBe(false);
    expect(depositSchema.safeParse({ ...valid, player: { kind: "new", name: "İ".repeat(80) } }).success).toBe(false);
  });
  it("rejects duplicate players, unsupported methods and client-supplied totals", () => {
    const players = [{ id, quantity: 3 }];
    const valid = { key, date, players, method: "DEPOSIT", displayedTariff: 4500 };
    expect(mabarSchema.safeParse(valid).success).toBe(true);
    expect(mabarSchema.safeParse({ ...valid, total: 1 }).success).toBe(false);
    expect(mabarSchema.safeParse({ ...valid, method: "OTHER" }).success).toBe(false);
    expect(mabarSchema.safeParse({ ...valid, players: [...players, { id: id.toUpperCase(), quantity: 1 }] }).success).toBe(false);
    for (const quantity of [0, -1, 1.5, 100, "3"]) {
      expect(mabarSchema.safeParse({ ...valid, players: [{ id, quantity }] }).success).toBe(false);
    }
    expect(mabarSchema.safeParse({ ...valid, players: Array(101).fill(players[0]) }).success).toBe(false);
  });
  it("requires a supported expense category and description", () => {
    const valid = { date, key, amount: "90000", category: "SHUTTLECOCK", description: "Kok" };
    expect(expenseSchema.safeParse(valid).success).toBe(true);
    expect(expenseSchema.safeParse({ ...valid, category: "DEPOSIT" }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...valid, description: " " }).success).toBe(false);
  });
});

describe("shared admin grant", () => {
  it("keeps the leading zero and verifies a salted PIN", async () => {
    const sample = String(randomInt(100, 1000)).padStart(4, "0");
    const salt = randomBytes(16).toString("hex");
    const hash = await hashPin(sample, salt);
    const config = { salt, hash, secret: randomBytes(32) };
    expect(pinSchema.parse(sample)).toBe(sample);
    for (const value of [Number(sample), sample.slice(1), " " + sample, sample + "\n", "١٢٣٤", "１２３４"]) {
      expect(pinSchema.safeParse(value).success).toBe(false);
    }
    expect(await verifyPin(sample, config)).toBe(true);
    expect(await verifyPin(sample.slice(1), config)).toBe(false);
  });
  it("rejects an expired, altered, or wrongly signed grant and configures the production cookie", () => {
    const secret = randomBytes(32);
    const now = Date.parse("2026-12-09T00:00:00Z");
    const token = createGrant(secret, now);
    const [payload, signature] = token.split(".");
    expect(checkGrant(token, secret, now + 1_799_000)).toBe(true);
    expect(checkGrant(token, secret, now + 1_800_000)).toBe(false);
    expect(checkGrant(`${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`, secret, now)).toBe(false);
    expect(checkGrant(token, randomBytes(32), now)).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    try { expect(grantCookie()).toMatchObject({ name: "__Host-tepokmania-admin", options: { secure: true, httpOnly: true, path: "/", sameSite: "strict" } }); }
    finally { vi.unstubAllEnvs(); }
  });
  it("fails closed on missing config and ignores local forwarded addresses", () => {
    vi.stubEnv("ADMIN_PIN_HASH", "");
    vi.stubEnv("APP_ORIGIN", "http://127.0.0.1:3000");
    vi.stubEnv("VERCEL", undefined);
    try {
      expect(() => securityConfig()).toThrow();
      expect(clientIdentity(new Headers({ "x-forwarded-for": "192.0.2.1" }), "http://127.0.0.1:3000")).toBe("local-loopback");
      expect(() => clientIdentity(new Headers({ "x-vercel-forwarded-for": "192.0.2.1" }), "https://example.com")).toThrow();
      expect(() => sameOrigin(new Request("http://127.0.0.1:3000", { method: "POST" }))).toThrow();
      expect(sameOrigin(new Request("http://127.0.0.1:3000", { method: "POST", headers: { Origin: "http://127.0.0.1:3000" } }))).toBe("http://127.0.0.1:3000");
    } finally { vi.unstubAllEnvs(); }
  });
});

describe("arrears image layout", () => {
  it("wraps long unbroken display names and paginates without dropping entries", () => {
    const name = "ABCDEFGHIJKLMNOPQRST".repeat(4);
    const measure = (line: string) => line.length * 12;
    expect(wrapName(name, 100, measure).join("")).toBe(name);
    const entries = Array.from({ length: 120 }, (_, i) => ({ name: `${i} ${name}`, amount: String(4500 + i) }));
    const { pages } = arrearsLayout(entries, measure);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((row) => row.amount)).toEqual(entries.map((entry) => entry.amount));
    expect(pages.flat().every((row) => row.lines.length >= 2)).toBe(true);
  });
});
