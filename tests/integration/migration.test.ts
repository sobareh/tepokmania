import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { getArrears, getDashboard, getPlayerBalances } from "@/lib/services/reads";
import { saveExpense } from "@/lib/services/writes";
import { applyPlan } from "../../scripts/migration/apply";
import { applyBalanceAdjustments } from "../../scripts/migration/balance-adjustments";
import { makePlan, rebuildPolicy } from "../../scripts/migration/plan";
import { assertLoopbackTestDatabase } from "../../scripts/local-database.mjs";
import { approvedFixture, legacyFixture, sampleRow, fixtureDate, rebuildFixture, rebuildReview } from "../fixtures/legacy";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_test");
const client = db();

beforeEach(async () => {
  await client.$transaction([
    client.balanceAdjustment.deleteMany(), client.legacyImportRow.deleteMany(), client.legacyImportBatch.deleteMany(), client.cashTransaction.deleteMany(),
    client.mabarDetail.deleteMany(), client.mabarSession.deleteMany(), client.depositTransaction.deleteMany(),
    client.player.deleteMany(), client.auditLog.deleteMany(), client.idempotencyRecord.deleteMany(),
  ]);
});
afterAll(() => client.$disconnect());

it("atomically imports the approved fixture, preserves provenance, and safely replays a concurrent submission", async () => {
  const plan = approvedFixture();
  const results = await Promise.all([
    applyPlan(client, plan, plan.approvalDigest),
    applyPlan(client, plan, plan.approvalDigest),
  ]);
  expect(results.map(({ replayed }) => replayed).sort()).toEqual([false, true]);
  expect(await getDashboard()).toMatchObject({ inflow: 109000n, outflow: 90000n, balance: 19000n });
  const stored = await client.player.findFirstOrThrow({ include: { deposits: true, details: { include: { session: true } } } });
  expect(stored.deposits[0].amount - stored.details.find(({ session }) => session.paymentMethod === "DEPOSIT")!.amount).toBe(86500n);
  expect(await client.legacyImportRow.count()).toBe(5);
  expect(await client.auditLog.count({ where: { actor: "MIGRATION" } })).toBe(1);

  const replacement = approvedFixture(legacyFixture([sampleRow("Log_Kas_Keluar", 3, fixtureDate, "Tambahan sintetis", 123)]));
  await expect(applyPlan(client, replacement, replacement.approvalDigest)).rejects.toThrow("different historical import");
  expect(await client.cashTransaction.count()).toBe(3);
  await saveExpense({ key: randomUUID(), date: fixtureDate, amount: "3000", category: "OTHER", description: "Setelah cutover" });
  await expect(applyPlan(client, plan, plan.approvalDigest)).resolves.toEqual({ replayed: true });
  expect((await getDashboard()).balance).toBe(16000n);
});

it("rejects replay when a stored historical amount differs from the approved plan", async () => {
  const plan = approvedFixture();
  await applyPlan(client, plan, plan.approvalDigest);
  await client.cashTransaction.update({ where: { id: plan.expenses[0].id }, data: { amount: 89999n } });
  await expect(applyPlan(client, plan, plan.approvalDigest)).rejects.toThrow("Imported cash transactions differs");
});

it("imports an owner-approved rebuild with audited digests and replays without changing arrears", async () => {
  const { source, pending } = rebuildFixture();
  await expect(applyPlan(client, pending, pending.approvalDigest)).rejects.toThrow("blocking findings");
  const plan = makePlan(source, rebuildReview(pending));
  await expect(applyPlan(client, plan, plan.approvalDigest)).resolves.toEqual({ replayed: false });
  await expect(applyPlan(client, plan, plan.approvalDigest)).resolves.toEqual({ replayed: true });
  expect(await getDashboard()).toMatchObject({ balance: 19000n, arrearsTotal: 4500n, arrearsCount: 1 });
  expect(await client.depositTransaction.count()).toBe(1);
  expect(await client.legacyImportRow.count()).toBe(7);
  expect(await client.auditLog.findFirstOrThrow({ where: { actor: "MIGRATION" } })).toMatchObject({
    metadata: { resolution: rebuildPolicy, reconciliationDigest: pending.reconciliation.digest, approvalDigest: plan.approvalDigest },
  });
});

it("rejects an invalid approval and rolls back the import marker on a populated ledger", async () => {
  const plan = approvedFixture();
  await expect(applyPlan(client, plan, "wrong")).rejects.toThrow("approval digest");
  await client.player.create({ data: { id: randomUUID(), name: "Pemain lain", normalizedName: "pemain lain" } });
  await expect(applyPlan(client, plan, plan.approvalDigest)).rejects.toThrow("empty ledger");
  expect(await client.legacyImportBatch.count()).toBe(0);
  expect(await client.legacyImportRow.count()).toBe(0);
  expect(await client.cashTransaction.count()).toBe(0);
});

it("rolls back financial rows when a database constraint fails late in the import", async () => {
  await client.$executeRaw`ALTER TABLE CashTransaction ADD CONSTRAINT test_m2_reject_cash CHECK (category <> 'CASH_MABAR')`;
  const plan = approvedFixture();
  try {
    await expect(applyPlan(client, plan, plan.approvalDigest)).rejects.toThrow();
    expect(await client.player.count()).toBe(0);
    expect(await client.mabarSession.count()).toBe(0);
    expect(await client.legacyImportBatch.count()).toBe(0);
    expect(await client.cashTransaction.count()).toBe(0);
  } finally {
    await client.$executeRaw`ALTER TABLE CashTransaction DROP CHECK test_m2_reject_cash`;
  }
});

it("adjusts the effective balance, audits signed differences and safely replays without touching imported rows", async () => {
  const plan = approvedFixture();
  await applyPlan(client, plan, plan.approvalDigest);
  const [player] = plan.players;
  const first = { auditId: randomUUID(), importApprovalDigest: plan.approvalDigest, date: "2026-12-10",
    reason: "Historical fixture correction", targets: [{ name: player.name, balance: "-10000" }] };
  const results = await Promise.all([applyBalanceAdjustments(client, first), applyBalanceAdjustments(client, first)]);
  expect(results.map(({ replayed }) => replayed).sort()).toEqual([false, true]);
  expect(await getArrears()).toEqual({ total: 10000n, players: [{ id: player.id, name: player.name, amount: "10000" }] });
  expect(await getDashboard()).toMatchObject({ balance: 19000n, arrearsTotal: 10000n });
  expect((await getPlayerBalances("", player.id, 1)).history[0]).toMatchObject({ kind: "ADJUSTMENT", amount: -96500n, date: "2026-12-10" });

  const correction = { ...first, auditId: randomUUID(), targets: [{ name: player.name, balance: "13500" }] };
  expect(await applyBalanceAdjustments(client, correction)).toMatchObject({ metadata: {
    players: [{ before: "-10000", after: "13500", adjustment: "23500" }], netAdjustment: "23500",
  } });
  await expect(applyBalanceAdjustments(client, first)).resolves.toHaveProperty("replayed", true);
  await expect(applyBalanceAdjustments(client, { ...correction, auditId: first.auditId })).rejects.toThrow("different request");
  expect((await getPlayerBalances("", player.id, 1)).player).toMatchObject({ topUp: 100000n, used: 13500n, balance: 13500n });
  expect(await getArrears()).toMatchObject({ total: 0n, players: [] });
  await expect(applyPlan(client, plan, plan.approvalDigest)).resolves.toHaveProperty("replayed", true);
  expect(await client.balanceAdjustment.count()).toBe(2);
  expect(await client.cashTransaction.count()).toBe(3);
  expect(await client.auditLog.count({ where: { action: "LEGACY_IMPORT" } })).toBe(1);
});

it("rolls back the adjustment audit if the balance entries cannot be written", async () => {
  const plan = approvedFixture();
  await applyPlan(client, plan, plan.approvalDigest);
  const auditId = randomUUID();
  await client.$executeRaw`ALTER TABLE BalanceAdjustment ADD CONSTRAINT test_reject_debit CHECK (amount > 0)`;
  try {
    await expect(applyBalanceAdjustments(client, { auditId, importApprovalDigest: plan.approvalDigest,
      date: "2026-12-10", reason: "Synthetic adjustment rollback", targets: [{ name: plan.players[0].name, balance: "0" }],
    })).rejects.toThrow();
    expect(await client.auditLog.findUnique({ where: { id: auditId } })).toBeNull();
    expect(await client.balanceAdjustment.count()).toBe(0);
  } finally {
    await client.$executeRaw`ALTER TABLE BalanceAdjustment DROP CHECK test_reject_debit`;
  }
});
