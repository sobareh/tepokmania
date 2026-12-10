import { db } from "@/lib/db/client";
import { Prisma } from "@/lib/db/generated/client";
import { dateKey, normalizeName, parseDate, todayJakarta } from "@/lib/format";

type Tx = Prisma.TransactionClient;
const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
const monthLabel = new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });

export async function playerLedger(tx: Tx) {
  const players = await tx.player.findMany({ orderBy: [{ normalizedName: "asc" }, { id: "asc" }], select: { id: true, name: true, isActive: true } });
  const topUps = await tx.depositTransaction.groupBy({ by: ["playerId"], _sum: { amount: true } });
  const charges = await tx.mabarDetail.groupBy({ by: ["playerId"], where: { session: { paymentMethod: "DEPOSIT" } }, _sum: { amount: true } });
  const adjustments = await tx.balanceAdjustment.groupBy({ by: ["playerId"], _sum: { amount: true } });
  const byTopUp = new Map(topUps.map(({ playerId, _sum }) => [playerId, _sum.amount ?? 0n]));
  const byCharge = new Map(charges.map(({ playerId, _sum }) => [playerId, _sum.amount ?? 0n]));
  const byAdjustment = new Map(adjustments.map(({ playerId, _sum }) => [playerId, _sum.amount ?? 0n]));
  return players.map((player) => {
    const topUp = byTopUp.get(player.id) ?? 0n;
    const used = byCharge.get(player.id) ?? 0n;
    return { ...player, topUp, used, balance: topUp - used + (byAdjustment.get(player.id) ?? 0n) };
  });
}

function arrearsFrom(players: Awaited<ReturnType<typeof playerLedger>>) {
  return players.filter(({ balance }) => balance < 0n).sort((a, b) =>
    a.balance === b.balance ? a.name.localeCompare(b.name, "id") : a.balance < b.balance ? -1 : 1);
}

export async function getDashboard() {
  const today = parseDate(todayJakarta())!;
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1));
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
    return { key: dateKey(date).slice(0, 7), label: monthLabel.format(date), inflow: 0n, outflow: 0n };
  });

  return db().$transaction(async (tx) => {
    const cash = await tx.cashTransaction.groupBy({ by: ["type"], _sum: { amount: true } });
    const daily = await tx.cashTransaction.groupBy({
      by: ["transactionDate", "type"], where: { transactionDate: { gte: start, lt: end } }, _sum: { amount: true },
    });
    const monthByKey = new Map(months.map((month) => [month.key, month]));
    for (const day of daily) {
      const month = monthByKey.get(dateKey(day.transactionDate).slice(0, 7));
      if (month) month[day.type === "IN" ? "inflow" : "outflow"] += day._sum.amount ?? 0n;
    }
    const players = arrearsFrom(await playerLedger(tx));
    const inflow = cash.find(({ type }) => type === "IN")?._sum.amount ?? 0n;
    const outflow = cash.find(({ type }) => type === "OUT")?._sum.amount ?? 0n;
    return {
      inflow, outflow, balance: inflow - outflow, arrearsTotal: sum(players.map(({ balance }) => -balance)),
      arrearsCount: players.length, months: months.map((month) => ({
        label: month.label, inflow: month.inflow.toString(), outflow: month.outflow.toString(),
      })),
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function getArrears() {
  return db().$transaction(async (tx) => {
    const players = arrearsFrom(await playerLedger(tx));
    return { total: sum(players.map(({ balance }) => -balance)), players: players.map(({ id, name, balance }) => ({ id, name, amount: (-balance).toString() })) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function getActivePlayers() {
  return db().player.findMany({
    where: { isActive: true }, select: { id: true, name: true }, orderBy: [{ normalizedName: "asc" }, { id: "asc" }],
  });
}

export async function getSessions(date: Date) {
  const sessions = await db().mabarSession.findMany({
    where: { sessionDate: date }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { details: { orderBy: { player: { normalizedName: "asc" } }, include: { player: { select: { name: true } } } }, receipt: { select: { amount: true } } },
  });
  const rows = sessions.map((session) => ({
    ...session, charges: sum(session.details.map(({ amount }) => amount)),
    participants: new Set(session.details.map(({ playerId }) => playerId)).size,
    collected: session.receipt?.amount ?? 0n,
  }));
  return {
    rows, charges: sum(rows.map(({ charges }) => charges)), collected: sum(rows.map(({ collected }) => collected)),
    participants: new Set(rows.flatMap(({ details }) => details.map(({ playerId }) => playerId))).size,
  };
}

const HISTORY_PAGE_SIZE = 25;
export type PlayerHistoryKind = "TOP_UP" | "DEPOSIT" | "CASH" | "ADJUSTMENT";

export async function getPlayerBalances(query: string, id: string, page: number) {
  return db().$transaction(async (tx) => {
    const matches = (await playerLedger(tx)).filter(({ name }) => normalizeName(name).includes(normalizeName(query)));
    const player = matches.find((row) => row.id === id);
    if (!player) return { matches, player, history: [], more: false };

    const offset = (page - 1) * HISTORY_PAGE_SIZE;
    const entries = await tx.$queryRaw<{ id: string; date: Date; amount: bigint; label: string; kind: PlayerHistoryKind; quantity: number | null }[]>`
      SELECT entry.id, entry.date, entry.amount, entry.label, entry.kind, entry.quantity
      FROM (
        SELECT d.id, d.transactionDate AS date, d.amount, 'Top-up deposit' AS label, 'TOP_UP' AS kind, NULL AS quantity, d.createdAt
        FROM DepositTransaction d WHERE d.playerId = ${player.id}
        UNION ALL
        SELECT d.id, s.sessionDate, d.amount, 'Patungan mabar', s.paymentMethod, d.quantity, s.createdAt
        FROM MabarDetail d JOIN MabarSession s ON d.sessionId = s.id WHERE d.playerId = ${player.id}
        UNION ALL
        SELECT a.id, a.adjustmentDate, a.amount, 'Penyesuaian saldo historis', 'ADJUSTMENT', NULL, a.createdAt
        FROM BalanceAdjustment a WHERE a.playerId = ${player.id}
      ) entry ORDER BY entry.date DESC, entry.createdAt DESC, entry.id DESC LIMIT ${HISTORY_PAGE_SIZE + 1} OFFSET ${offset}
    `;
    const history = entries.slice(0, HISTORY_PAGE_SIZE).map((entry) => ({ ...entry, date: dateKey(entry.date) }));
    return { matches, player, history, more: entries.length > HISTORY_PAGE_SIZE };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
