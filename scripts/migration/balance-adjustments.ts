import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@/lib/db/generated/client";
import { normalizeName, parseDate } from "@/lib/format";
import { playerLedger } from "@/lib/services/reads";
import { ImportBlocked } from "./errors";
import { canonical, sha } from "./source";

export const balanceReviewSchema = z.strictObject({
  auditId: z.uuid(),
  importApprovalDigest: z.string().regex(/^[a-f0-9]{64}$/),
  date: z.string().refine((value) => parseDate(value) !== null),
  reason: z.string().trim().min(1).max(500),
  targets: z.array(z.strictObject({
    name: z.string().trim().min(1).max(80),
    balance: z.string().regex(/^(?:0|-?[1-9][0-9]{0,17})$/),
  })).min(1).max(250).refine((targets) => new Set(targets.map(({ name }) => normalizeName(name))).size === targets.length),
});

export async function applyBalanceAdjustments(client: PrismaClient, input: z.input<typeof balanceReviewSchema>) {
  const review = balanceReviewSchema.parse(input);
  const { auditId, importApprovalDigest, date, reason } = review;
  const action = "HISTORICAL_BALANCE_ADJUSTMENT";
  const targets = review.targets.map(({ name, balance }) => ({ name: normalizeName(name), balance }))
    .sort((a, b) => a.name.localeCompare(b.name, "id"));
  const fingerprint = sha(canonical({ action, importApprovalDigest, date, reason, targets }));

  for (let attempt = 0; ; attempt++) {
    try {
      return await client.$transaction(async (tx) => {
        const batch = await tx.legacyImportBatch.findUnique({ where: { id: 1 } });
        if (batch?.approvalDigest !== importApprovalDigest) throw new ImportBlocked("The target historical import does not match the approved digest.");
        const existing = await tx.auditLog.findUnique({ where: { id: auditId } });
        if (existing) {
          const metadata = existing.metadata;
          if (existing.actor !== "MIGRATION" || existing.action !== action || !metadata ||
              typeof metadata !== "object" || Array.isArray(metadata) || metadata.fingerprint !== fingerprint) {
            throw new ImportBlocked("This audit ID is already assigned to a different request.");
          }
          return { auditId, replayed: true, metadata };
        }

        const references = await tx.legacyImportRow.findMany({ where: { batchId: 1, entityType: "Player" }, select: { entityId: true } });
        const importedIds = new Set(references.map(({ entityId }) => entityId));
        const ledger = new Map((await playerLedger(tx)).map((player) => [normalizeName(player.name), player]));
        const players = targets.map(({ name, balance }) => {
          const player = ledger.get(name);
          if (!player || !importedIds.has(player.id)) throw new ImportBlocked(`Player is not present in the approved historical import: ${name}`);
          return {
            playerId: player.id, name: player.name, before: player.balance.toString(), after: balance,
            adjustment: (BigInt(balance) - player.balance).toString(),
          };
        });
        const rows = players.filter(({ adjustment }) => adjustment !== "0").map(({ playerId, adjustment }) => ({
          id: randomUUID(), auditId, playerId, amount: BigInt(adjustment), adjustmentDate: parseDate(date)!,
        }));
        const metadata = { importApprovalDigest, sourceDigest: batch.sourceDigest, fingerprint, date, reason, players,
          adjustmentCount: rows.length, netAdjustment: rows.reduce((total, { amount }) => total + amount, 0n).toString() };
        await tx.auditLog.create({ data: { id: auditId, actor: "MIGRATION", action, entityType: "BalanceAdjustment", entityId: auditId, metadata } });
        if (rows.length) await tx.balanceAdjustment.createMany({ data: rows });

        const applied = new Map((await playerLedger(tx)).map(({ id, balance }) => [id, balance.toString()]));
        if (players.some(({ playerId, after }) => applied.get(playerId) !== after)) throw new ImportBlocked("Adjusted balances do not match the approved targets.");
        return { auditId, replayed: false, metadata };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 30_000 });
    } catch (error) {
      if (attempt < 2 && error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) continue;
      throw error;
    }
  }
}
