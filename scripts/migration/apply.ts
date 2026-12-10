import { Prisma, type PrismaClient } from "@/lib/db/generated/client";
import { parseDate } from "@/lib/format";
import { stableId, type ImportPlan } from "./plan";
import { canonical, sha } from "./source";
import { ImportBlocked } from "./errors";

const batchId = 1;

function assertApproval(plan: ImportPlan, approval: string) {
  if (!plan.ready || plan.findings.some(({ level }) => level === "blocking")) {
    throw new ImportBlocked("Review has unresolved blocking findings.");
  }
  const payload = Object.fromEntries(Object.entries(plan).filter(([key]) => !["ready", "approvalDigest", "reconciliation"].includes(key)));
  if (approval !== plan.approvalDigest || sha(canonical(payload)) !== plan.approvalDigest) {
    throw new ImportBlocked("The approval digest does not match this plan.");
  }
  if (plan.review.rebuild && (plan.reconciliation.status !== "approved" ||
      plan.review.rebuild.reconciliationDigest !== plan.reconciliation.digest)) {
    throw new ImportBlocked("The rebuild policy requires a verified reconciliation approval.");
  }
}

async function batches<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>) {
  for (let start = 0; start < rows.length; start += 250) {
    await insert(rows.slice(start, start + 250));
  }
}

function cashRows(plan: ImportPlan) {
  return [
    ...plan.deposits.map(({ id, date, amount, key }) => ({
      id: stableId("legacy-deposit-receipt", key), type: "IN" as const, category: "DEPOSIT" as const,
      depositId: id, sessionId: null, transactionDate: parseDate(date)!, amount,
      description: "Top-up deposit historis", legacySourceKey: sha(`deposit-receipt:${key}`),
    })),
    ...plan.sessions.filter(({ cashConfirmed }) => cashConfirmed).map(({ id, key, date, receipt }) => ({
      id: stableId("legacy-mabar-receipt", key), type: "IN" as const, category: "CASH_MABAR" as const,
      depositId: null, sessionId: id, transactionDate: parseDate(date)!, amount: receipt,
      description: "Pembayaran mabar historis", legacySourceKey: sha(`mabar-receipt:${key}`),
    })),
    ...plan.expenses.map(({ id, date, amount, description, key }) => ({
      id, type: "OUT" as const, category: "OTHER" as const, depositId: null, sessionId: null,
      transactionDate: parseDate(date)!, amount, description, legacySourceKey: key,
    })),
  ];
}

async function verifyRows<T extends { id: string }, R extends object>(
  label: string,
  expected: T[],
  read: (ids: string[]) => Promise<R[]>,
) {
  const verified: R[] = [];
  await batches(expected, async (scope) => {
    const actual = await read(scope.map(({ id }) => id));
    if (canonical(actual.map(canonical).sort()) !== canonical(scope.map(canonical).sort())) {
      throw new ImportBlocked(`Imported ${label} differs from the approved reconciliation.`);
    }
    verified.push(...actual);
  });
  return verified;
}

async function verifyImportedLedger(tx: Prisma.TransactionClient, plan: ImportPlan) {
  const playerIds = new Map(plan.players.map(({ key, id }) => [key, id]));
  const sessionMethods = new Map(plan.sessions.map(({ id, method }) => [id, method]));
  await verifyRows("players", plan.players.map(({ id, key, name }) => ({ id, normalizedName: key, name })), (ids) =>
    tx.player.findMany({ where: { id: { in: ids } }, select: { id: true, normalizedName: true, name: true } }));
  await verifyRows("sessions", plan.sessions.map(({ id, date, method, tariff, legacyId }) => ({
    id, sessionDate: parseDate(date)!, paymentMethod: method, pricePerShuttle: tariff, legacyReference: legacyId,
  })), (ids) => tx.mabarSession.findMany({ where: { id: { in: ids } }, select: {
    id: true, sessionDate: true, paymentMethod: true, pricePerShuttle: true, legacyReference: true,
  } }));
  const deposits = await verifyRows("deposits", plan.deposits.map(({ id, player, date, amount, key }) => ({
    id, playerId: playerIds.get(player)!, transactionDate: parseDate(date)!, amount, legacySourceKey: key,
  })), (ids) => tx.depositTransaction.findMany({ where: { id: { in: ids } }, select: {
    id: true, playerId: true, transactionDate: true, amount: true, legacySourceKey: true,
  } }));
  const details = await verifyRows("mabar lines", plan.sessions.flatMap(({ id: sessionId, details }) =>
    details.map(({ id, player, quantity, amount }) => ({ id, sessionId, playerId: playerIds.get(player)!, quantity, amount })),
  ), (ids) => tx.mabarDetail.findMany({ where: { id: { in: ids } }, select: {
    id: true, sessionId: true, playerId: true, quantity: true, amount: true,
  } }));
  const cash = await verifyRows("cash transactions", cashRows(plan),
    (ids) => tx.cashTransaction.findMany({ where: { id: { in: ids } }, select: {
      id: true, depositId: true, sessionId: true, type: true, category: true, amount: true, transactionDate: true, description: true, legacySourceKey: true,
    } }));
  const balances = new Map(plan.players.map(({ id }) => [id, 0n]));
  for (const row of deposits) balances.set(row.playerId, balances.get(row.playerId)! + row.amount);
  for (const row of details) {
    if (sessionMethods.get(row.sessionId) === "DEPOSIT") balances.set(row.playerId, balances.get(row.playerId)! - row.amount);
  }
  const cashBalance = cash.reduce((balance, row) => balance + (row.type === "IN" ? row.amount : -row.amount), 0n);
  if (cashBalance !== plan.totals.reconstructedCash || plan.players.some(({ id, loggedBalance }) => balances.get(id) !== loggedBalance)) {
    throw new ImportBlocked("Written balances do not match the approved reconciliation.");
  }

  const provenance = await tx.legacyImportRow.count({ where: { batchId } });
  const audit = await tx.auditLog.count({ where: { id: stableId("legacy-import-audit", plan.approvalDigest), actor: "MIGRATION" } });
  if (provenance !== plan.rows.length || audit !== 1) throw new ImportBlocked("Imported provenance or audit count does not match the approved reconciliation.");
}

async function writeLedger(tx: Prisma.TransactionClient, plan: ImportPlan) {
  const players = new Map(plan.players.map(({ key, id }) => [key, id]));
  const playerId = (key: string) => {
    const id = players.get(key);
    if (!id) throw new ImportBlocked("Import references an unknown player.");
    return id;
  };
  await batches(plan.players.map(({ id, name, key }) => ({ id, name, normalizedName: key })), (data) => tx.player.createMany({ data }));
  await batches(plan.deposits.map(({ id, player, date, amount, key }) => ({
    id, playerId: playerId(player), transactionDate: parseDate(date)!, amount,
    idempotencyKey: stableId("legacy-topup-request", key), legacySourceKey: key,
  })), (data) => tx.depositTransaction.createMany({ data }));
  await batches(plan.sessions.map(({ id, date, method, tariff, legacyId }) => ({
    id, sessionDate: parseDate(date)!, paymentMethod: method, pricePerShuttle: tariff, legacyReference: legacyId,
  })), (data) => tx.mabarSession.createMany({ data }));
  await batches(plan.sessions.flatMap(({ id: sessionId, details }) => details.map(({ id, player, quantity, amount }) => ({
    id, sessionId, playerId: playerId(player), quantity, amount,
  }))), (data) => tx.mabarDetail.createMany({ data }));

  await batches(cashRows(plan), (data) => tx.cashTransaction.createMany({ data }));

  await batches(plan.rows.map(({ key, sheet, row, digest, disposition, entity }) => ({
    key, batchId, sheet, rowNumber: row, digest, disposition, entityType: entity?.type, entityId: entity?.id,
  })), (data) => tx.legacyImportRow.createMany({ data }));

  await tx.auditLog.create({ data: {
    id: stableId("legacy-import-audit", plan.approvalDigest), actor: "MIGRATION", action: "LEGACY_IMPORT", entityType: "LegacyImportBatch",
    entityId: stableId("legacy-import-batch", plan.sourceDigest),
    metadata: { sourceDigest: plan.sourceDigest, approvalDigest: plan.approvalDigest, rows: plan.rows.length,
      ...(plan.review.rebuild && { resolution: plan.review.rebuild.policy, reconciliationDigest: plan.review.rebuild.reconciliationDigest }) },
  } });
  await verifyImportedLedger(tx, plan);
}

export async function applyPlan(client: PrismaClient, plan: ImportPlan, approval: string) {
  assertApproval(plan, approval);
  const committed = () => client.$transaction(async (tx) => {
    const batch = await tx.legacyImportBatch.findUnique({ where: { id: batchId } });
    if (!batch) return false;
    if (batch.sourceDigest !== plan.sourceDigest || batch.approvalDigest !== plan.approvalDigest) {
      throw new ImportBlocked("This ledger already has a different historical import.");
    }
    await verifyImportedLedger(tx, plan);
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 180_000 });
  if (await committed()) return { replayed: true };
  try {
    await client.$transaction(async (tx) => {
      await tx.legacyImportBatch.create({ data: {
        id: batchId, sourceDigest: plan.sourceDigest, approvalDigest: plan.approvalDigest, totals: JSON.parse(canonical(plan.totals)),
      } });
      const existing = await tx.player.count() + await tx.depositTransaction.count() + await tx.cashTransaction.count() +
        await tx.mabarSession.count() + await tx.mabarDetail.count() + await tx.auditLog.count() +
        await tx.idempotencyRecord.count() + await tx.legacyImportRow.count();
      if (existing > 0) throw new ImportBlocked("Initial historical import requires an empty ledger.");
      await writeLedger(tx, plan);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 180_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code) && await committed()) {
      return { replayed: true };
    }
    throw error;
  }
  return { replayed: false };
}
