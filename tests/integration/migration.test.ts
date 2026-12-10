import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { getDashboard } from "@/lib/services/reads";
import { saveExpense } from "@/lib/services/writes";
import { applyPlan } from "../../scripts/migration/apply";
import { assertLoopbackTestDatabase } from "../../scripts/local-database.mjs";
import { approvedFixture, legacyFixture, sampleRow, fixtureDate } from "../fixtures/legacy";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_test");
const client = db();

beforeEach(async () => {
  await client.$transaction([
    client.legacyImportRow.deleteMany(), client.legacyImportBatch.deleteMany(), client.cashTransaction.deleteMany(),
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
