import { randomUUID } from "node:crypto";
import { createConnection } from "mariadb";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkDatabaseHealth, db, observeDatabase } from "@/lib/db/client";
import { parseDate, todayJakarta } from "@/lib/format";
import { checkLimitedPin } from "@/lib/security/limiter";
import { getArrears, getDashboard, getPlayerBalances, getSessions } from "@/lib/services/reads";
import { saveDeposit, saveExpense, saveMabar } from "@/lib/services/writes";
import { assertLoopbackTestDatabase } from "../../scripts/local-database.mjs";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_test");
const client = db();
const date = "2026-12-09";
const expense = (key = randomUUID()) => ({ key, date, amount: "90000", category: "SHUTTLECOCK" as const, description: "Kok uji" });
const deposit = (name: string, key = randomUUID()) => ({ key, date, amount: "100000", player: { kind: "new" as const, name } });

async function topUp(name: string) {
  const saved = await saveDeposit(deposit(name));
  return client.depositTransaction.findUniqueOrThrow({ where: { id: saved.result.id }, include: { receipt: true } });
}

beforeEach(async () => {
  await client.$transaction([
    client.balanceAdjustment.deleteMany(), client.cashTransaction.deleteMany(), client.mabarDetail.deleteMany(), client.mabarSession.deleteMany(),
    client.depositTransaction.deleteMany(), client.player.deleteMany(), client.auditLog.deleteMany(),
    client.idempotencyRecord.deleteMany(), client.pinRateLimit.deleteMany(),
    client.setting.update({ where: { key: "price_per_shuttle" }, data: { value: 4500n } }),
  ]);
});
afterAll(() => client.$disconnect());

describe("MySQL ledger", () => {
  it("reuses the runtime client and serves consistent snapshot reads and an uncached health query", async () => {
    expect(db()).toBe(client);
    const empty = await getDashboard();
    expect(empty).toMatchObject({ balance: 0n, arrearsTotal: 0n, arrearsCount: 0 });
    expect(empty.months).toHaveLength(6);
    expect(empty.months.every(({ inflow, outflow }) => inflow === "0" && outflow === "0")).toBe(true);

    const first = await topUp("Pemain Snapshot");
    await saveExpense({ ...expense(), date: todayJakarta() });
    const [dashboard, player, missing, arrears, health] = await Promise.all([
      getDashboard(), getPlayerBalances("snapshot", first.playerId, 1), getPlayerBalances("missing", first.playerId, 1),
      getArrears(), checkDatabaseHealth(),
    ]);
    expect(dashboard).toMatchObject({ inflow: 100000n, outflow: 90000n, balance: 10000n });
    expect(dashboard.months.at(-1)?.outflow).toBe("90000");
    expect(player.player?.balance).toBe(100000n);
    expect(player.history).toHaveLength(1);
    expect(missing).toMatchObject({ matches: [], history: [], more: false });
    expect(arrears).toEqual({ total: 0n, players: [] });
    expect(health).toMatchObject({ ok: true, acquireMs: expect.any(Number), queryMs: expect.any(Number) });
  });

  it("diagnoses an interactive acquisition timeout and releases the pool for later reads", async () => {
    const limit = Number(process.env.DATABASE_CONNECTION_LIMIT ?? "5");
    const gate = Promise.withResolvers<void>();
    const occupied = Array.from({ length: limit }, () => {
      const entered = Promise.withResolvers<void>();
      const transaction = client.$transaction(async () => {
        entered.resolve();
        await gate.promise;
      });
      return { entered: entered.promise, transaction };
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await Promise.all(occupied.map(({ entered }) => entered));
      await expect(observeDatabase("fixture_transaction", () => client.$transaction(async () => {}, { maxWait: 50 }), true))
        .rejects.toMatchObject({ code: "P2028" });
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: "db_operation_failed", operation: "fixture_transaction",
        category: "transaction_acquire_timeout", pool: expect.objectContaining({ active: limit, idle: 0 }) }));
    } finally {
      gate.resolve();
      await Promise.all(occupied.map(({ transaction }) => transaction));
      warn.mockRestore();
    }
    expect(await checkDatabaseHealth()).toMatchObject({ ok: true });
  });

  it("logs slow execution without recording SQL text or query parameters", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await observeDatabase("fixture_slow_query", () => client.$queryRaw`SELECT SLEEP(1.1), ${"private fixture value"} AS value`);
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: "db_slow_query", durationMs: expect.any(Number) }));
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(/private fixture value|SELECT SLEEP/);
    } finally {
      warn.mockRestore();
    }
  });

  it("reconciles the four required transactions and counts cash once", async () => {
    const first = await topUp("Pemain Uji A");
    expect(first.receipt).toMatchObject({ type: "IN", category: "DEPOSIT", amount: 100000n, transactionDate: parseDate(date) });
    const payload = { date, displayedTariff: 4500, players: [{ id: first.playerId, quantity: 3 }] };
    await saveMabar({ ...payload, key: randomUUID(), method: "DEPOSIT" });
    await saveMabar({ ...payload, key: randomUUID(), method: "CASH", players: [{ id: first.playerId, quantity: 2 }] });
    await saveExpense(expense());
    expect(await getDashboard()).toMatchObject({ inflow: 109000n, outflow: 90000n, balance: 19000n, arrearsTotal: 0n });
    const result = await getPlayerBalances("uji a", first.playerId, 1);
    expect(result.player).toMatchObject({ balance: 86500n, topUp: 100000n, used: 13500n });
    expect(result.history.map(({ kind }) => kind)).toEqual(["CASH", "DEPOSIT", "TOP_UP"]);
    const sessions = await getSessions(parseDate(date)!);
    expect(sessions).toMatchObject({ participants: 1, charges: 22500n, collected: 9000n });
    expect(sessions.rows.map(({ pricePerShuttle }) => pricePerShuttle)).toEqual([4500n, 4500n]);
    expect(await client.cashTransaction.count()).toBe(3);
    expect(await client.auditLog.count({ where: { actor: "ADMIN_PIN" } })).toBe(4);
  });

  it("sums only negative balances and preserves old stored business dates", async () => {
    const first = await topUp("Positif Uji");
    const playerId = randomUUID();
    await client.player.create({ data: { id: playerId, name: "Tunggakan Uji", normalizedName: "tunggakan uji" } });
    const oldDate = "2020-02-29";
    await saveMabar({ date: oldDate, displayedTariff: 4500, key: randomUUID(), method: "DEPOSIT", players: [{ id: playerId, quantity: 1 }] });
    expect(await getArrears()).toEqual({ total: 4500n, players: [{ id: playerId, name: "Tunggakan Uji", amount: "4500" }] });
    expect(await getDashboard()).toMatchObject({ balance: 100000n, arrearsCount: 1 });
    expect((await getPlayerBalances("", playerId, 1)).history[0].date).toBe(oldDate);
    expect((await getPlayerBalances("", first.playerId, 1)).player?.balance).toBe(100000n);
    await saveDeposit({ key: randomUUID(), date, amount: "4500", player: { kind: "existing", id: playerId } });
    expect((await getPlayerBalances("", playerId, 1)).player?.balance).toBe(0n);
    expect(await getArrears()).toEqual({ total: 0n, players: [] });
  });

  it("rolls back the new player, deposit, and key when the cash receipt insert fails", async () => {
    const url = new URL(process.env.DATABASE_URL!);
    const connection = await createConnection({
      host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port || "3306"),
      user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
    });
    const input = deposit("Rollback Uji");
    try {
      const existing = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'CashTransaction' AND CONSTRAINT_NAME = 'test_reject_receipt'");
      if (existing.length) await connection.query("ALTER TABLE CashTransaction DROP CHECK test_reject_receipt");
      await connection.query("ALTER TABLE CashTransaction ADD CONSTRAINT test_reject_receipt CHECK (description <> 'Top-up deposit')");
      try {
        await expect(saveDeposit(input)).rejects.toThrow();
        expect(await client.player.count()).toBe(0);
        expect(await client.depositTransaction.count()).toBe(0);
        expect(await client.cashTransaction.count()).toBe(0);
        expect(await client.idempotencyRecord.count()).toBe(0);
      } finally {
        await connection.query("ALTER TABLE CashTransaction DROP CHECK test_reject_receipt");
      }
    } finally {
      await connection.end();
    }
    await expect(saveDeposit(input)).resolves.toHaveProperty("replayed", false);
  });

  it("replays concurrent submissions for all workflows and rejects reuse with a changed fingerprint", async () => {
    const topUpInput = deposit("Konkurensi Uji");
    const [a, b] = await Promise.all([saveDeposit(topUpInput), saveDeposit(topUpInput)]);
    expect(a.result).toEqual(b.result);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    const player = await client.player.findFirstOrThrow();
    const mabar = { key: randomUUID(), date, displayedTariff: 4500, method: "CASH" as const, players: [{ id: player.id, quantity: 2 }] };
    const out = expense();
    for (const operation of [() => saveMabar(mabar), () => saveExpense(out)]) {
      const [first, second] = await Promise.all([operation(), operation()]);
      expect(first.result).toEqual(second.result);
      expect([first.replayed, second.replayed].sort()).toEqual([false, true]);
    }
    await expect(saveExpense({ ...out, amount: "1" })).rejects.toMatchObject({ code: "KEY_REUSED", status: 409 });
    await expect(saveExpense(expense(topUpInput.key))).rejects.toMatchObject({ code: "KEY_REUSED" });
    expect(await client.depositTransaction.count()).toBe(1);
    expect(await client.mabarSession.count()).toBe(1);
    expect(await client.cashTransaction.count()).toBe(3);
  });

  it("rejects a stale tariff and inactive or unknown players without consuming the request key", async () => {
    const player = await topUp("Tarif Uji");
    const payload = { key: randomUUID(), date, displayedTariff: 4500, method: "CASH" as const, players: [{ id: player.playerId, quantity: 2 }] };
    await client.setting.update({ where: { key: "price_per_shuttle" }, data: { value: 5100n } });
    await expect(saveMabar(payload)).rejects.toMatchObject({ code: "TARIFF_CHANGED", data: { tariff: 5100 } });
    expect(await client.mabarSession.count()).toBe(0);
    const result = await saveMabar({ ...payload, displayedTariff: 5100 });
    expect(result.result.amount).toBe("10200");
    await client.player.update({ where: { id: player.playerId }, data: { isActive: false } });
    for (const id of [player.playerId, randomUUID()]) {
      const key = randomUUID();
      await expect(saveMabar({ ...payload, key, displayedTariff: 5100, players: [{ id, quantity: 1 }] })).rejects.toMatchObject({ code: "PLAYER_INACTIVE" });
      await expect(saveDeposit({ ...deposit(""), key, player: { kind: "existing", id } })).rejects.toMatchObject({ code: "PLAYER_INACTIVE" });
      expect(await client.idempotencyRecord.findUnique({ where: { key } })).toBeNull();
    }
  });

  it("enforces normalized name uniqueness, positive cash, and restrictive deletion in the database", async () => {
    const first = await topUp("Uniqué Uji");
    await expect(saveDeposit(deposit("  UNIQUÉ UJI  "))).rejects.toMatchObject({ code: "PLAYER_EXISTS" });
    await expect(client.player.delete({ where: { id: first.playerId } })).rejects.toThrow();
    await expect(client.cashTransaction.create({ data: {
      id: randomUUID(), amount: -1n, type: "OUT", category: "OTHER", transactionDate: parseDate(date)!, description: "invalid",
    } })).rejects.toThrow();
    await expect(client.cashTransaction.create({ data: {
      id: randomUUID(), amount: 1n, type: "IN", category: "OTHER", transactionDate: parseDate(date)!, description: "invalid",
    } })).rejects.toThrow();
    await expect(client.cashTransaction.create({ data: {
      id: randomUUID(), amount: 1n, type: "IN", category: "CASH_MABAR", transactionDate: parseDate(date)!, description: "missing source",
    } })).rejects.toThrow();
  });
});

describe("persistent PIN limits", () => {
  it("admits five concurrent failures per client and purges expired failures", async () => {
    const verify = vi.fn(async () => false);
    const key = "1".repeat(64);
    const results = await Promise.all(Array.from({ length: 7 }, () => checkLimitedPin(key, verify)));
    expect(verify).toHaveBeenCalledTimes(5);
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.filter((result) => !result.allowed).every((result) => (result.retryAfter ?? 0) > 0)).toBe(true);
    await client.pinRateLimit.updateMany({ data: { expiresAt: new Date(0) } });
    await expect(checkLimitedPin(key, async () => true)).resolves.toMatchObject({ allowed: true, valid: true });
    expect(await client.pinRateLimit.count()).toBe(0);
  });

  it("blocks a new client before verification after thirty global failures", async () => {
    for (let index = 0; index < 30; index++) {
      const result = await checkLimitedPin(index.toString(16).padStart(64, "0"), async () => false);
      expect(result.allowed).toBe(true);
    }
    const verify = vi.fn(async () => true);
    await expect(checkLimitedPin("f".repeat(64), verify)).resolves.toMatchObject({ allowed: false, valid: false });
    expect(verify).not.toHaveBeenCalled();
    expect(await client.pinRateLimit.count()).toBe(30);
  });
});
