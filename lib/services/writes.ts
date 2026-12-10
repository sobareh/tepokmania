import { createHash, randomUUID } from "node:crypto";
import { db, observeDatabase } from "@/lib/db/client";
import { Prisma } from "@/lib/db/generated/client";
import { AppError } from "@/lib/errors";
import { normalizeName, parseDate } from "@/lib/format";
import { MAX_TARIFF, TARIFF_KEY, type DepositInput, type ExpenseInput, type MabarInput } from "@/lib/validation";

type Tx = Prisma.TransactionClient;
type Result = { id: string; amount: string };
type Operation = "DEPOSIT" | "MABAR" | "EXPENSE";

function isPrismaError(error: unknown, code: string) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

async function withIdempotency(
  operation: Operation,
  key: string,
  payload: unknown,
  write: (tx: Tx) => Promise<Result>,
) {
  const fingerprint = createHash("sha256").update(JSON.stringify([operation, payload])).digest("hex");
  return observeDatabase(`write_${operation.toLowerCase()}`, async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await db().$transaction(async (tx) => {
          await tx.idempotencyRecord.create({ data: { key, fingerprint } });
          const result = await write(tx);
          await tx.idempotencyRecord.update({ where: { key }, data: { result } });
          return result;
        });
        return { result, replayed: false };
      } catch (error) {
        if (isPrismaError(error, "P2034") && attempt < 2) continue;
        if (!isPrismaError(error, "P2002")) throw error;
        const existing = await db().idempotencyRecord.findUnique({ where: { key } });
        if (!existing) throw error;
        if (existing.fingerprint !== fingerprint) {
          throw new AppError(409, "KEY_REUSED", "Referensi pengiriman sudah dipakai untuk transaksi lain.");
        }
        return { result: existing.result as Result, replayed: true };
      }
    }
  }, true);
}

async function activePlayers(tx: Tx, ids: string[]) {
  const players = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM Player WHERE id IN (${Prisma.join(ids)}) AND isActive = true ORDER BY id FOR SHARE
  `;
  if (players.length !== ids.length) throw new AppError(422, "PLAYER_INACTIVE", "Pilih pemain yang masih aktif.");
}

export async function getTariff(tx?: Tx, lock = false): Promise<number> {
  if (!tx) return observeDatabase("shuttlecock_tariff", () => getTariff(db(), lock));
  const row = lock
    ? (await tx.$queryRaw<{ value: bigint }[]>`SELECT value FROM Setting WHERE \`key\` = ${TARIFF_KEY} FOR SHARE`)[0]
    : await tx.setting.findUnique({ where: { key: TARIFF_KEY } });
  const value = Number(row?.value);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_TARIFF) {
    throw new AppError(503, "TARIFF_UNAVAILABLE", "Tarif kok belum tersedia.");
  }
  return value;
}

async function audit(tx: Tx, action: Operation, entityType: string, entityId: string, metadata: Prisma.InputJsonObject) {
  await tx.auditLog.createMany({ data: [{ id: randomUUID(), actor: "ADMIN_PIN", action, entityType, entityId, metadata }] });
}

export async function saveDeposit(input: DepositInput) {
  const { key, date, amount, player } = input;
  const canonicalPlayer = player.kind === "existing" ? { ...player, id: player.id.toLowerCase() } : player;

  try {
    return await withIdempotency("DEPOSIT", key, { date, amount, player: canonicalPlayer }, async (tx) => {
      const transactionDate = parseDate(date)!;
      const value = BigInt(amount);
      const id = randomUUID();
      let playerId: string;
      if (canonicalPlayer.kind === "new") {
        playerId = randomUUID();
        await tx.player.create({ data: { id: playerId, name: canonicalPlayer.name, normalizedName: normalizeName(canonicalPlayer.name) } });
      } else {
        playerId = canonicalPlayer.id;
        await activePlayers(tx, [playerId]);
      }
      await tx.depositTransaction.create({ data: { id, playerId, amount: value, transactionDate, idempotencyKey: key } });
      await tx.cashTransaction.create({ data: { id: randomUUID(), type: "IN", category: "DEPOSIT", amount: value, transactionDate, description: "Top-up deposit", depositId: id } });
      await audit(tx, "DEPOSIT", "DepositTransaction", id, { amount, newPlayer: canonicalPlayer.kind === "new" });
      return { id, amount };
    });
  } catch (error) {
    if (isPrismaError(error, "P2002") && canonicalPlayer.kind === "new") {
      throw new AppError(409, "PLAYER_EXISTS", "Nama pemain sudah tersedia. Pilih pemain yang sudah ada.");
    }
    throw error;
  }
}

export async function saveMabar(input: MabarInput) {
  const { key, date, method, displayedTariff } = input;
  const players = input.players.map(({ id, quantity }) => ({ id: id.toLowerCase(), quantity })).sort((a, b) => a.id.localeCompare(b.id));
  return withIdempotency("MABAR", key, { date, method, displayedTariff, players }, async (tx) => {
    const tariff = await getTariff(tx, true);
    if (tariff !== displayedTariff) {
      throw new AppError(409, "TARIFF_CHANGED", "Tarif kok berubah. Tinjau kembali jumlah tagihan.", { tariff });
    }
    await activePlayers(tx, players.map(({ id }) => id));
    const id = randomUUID();
    const sessionDate = parseDate(date)!;
    const details = players.map(({ id: playerId, quantity }) => ({
      id: randomUUID(), playerId, quantity, amount: BigInt(quantity) * BigInt(tariff),
    }));
    const total = details.reduce((sum, line) => sum + line.amount, 0n);
    await tx.mabarSession.create({ data: {
      id, sessionDate, paymentMethod: method, pricePerShuttle: BigInt(tariff), details: { createMany: { data: details } },
    } });
    if (method === "CASH") {
      await tx.cashTransaction.create({ data: {
        id: randomUUID(), type: "IN", category: "CASH_MABAR", amount: total, transactionDate: sessionDate,
        description: "Pembayaran mabar", sessionId: id,
      } });
    }
    const amount = total.toString();
    await audit(tx, "MABAR", "MabarSession", id, { amount, participants: players.length, method, tariff });
    return { id, amount };
  });
}

export async function saveExpense(input: ExpenseInput) {
  const { key, amount, date, description, category } = input;
  return withIdempotency("EXPENSE", key, { amount, date, description, category }, async (tx) => {
    const id = randomUUID();
    await tx.cashTransaction.create({ data: {
      id, type: "OUT", category, amount: BigInt(amount), transactionDate: parseDate(date)!, description,
    } });
    await audit(tx, "EXPENSE", "CashTransaction", id, { amount, category });
    return { id, amount };
  });
}
