import { db, readDatabase } from '@/lib/db/client';
import { Prisma } from '@/lib/db/generated/client';
import { dateKey, normalizeName, parseDate, todayJakarta } from '@/lib/format';

type QueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
const sum = (values: bigint[]) =>
  values.reduce((total, value) => total + value, 0n);
const monthLabel = new Intl.DateTimeFormat('id-ID', {
  month: 'short',
  year: '2-digit',
  timeZone: 'UTC',
});

// Each public ledger read uses one InnoDB statement snapshot, including adjustment rows.
const playerLedgerCte = Prisma.sql`
  top_ups AS (SELECT playerId, SUM(amount) AS total FROM DepositTransaction GROUP BY playerId),
  charges AS (
    SELECT d.playerId, SUM(d.amount) AS total FROM MabarDetail d
    JOIN MabarSession s ON s.id = d.sessionId AND s.paymentMethod = 'DEPOSIT' GROUP BY d.playerId
  ),
  adjustments AS (SELECT playerId, SUM(amount) AS total FROM BalanceAdjustment GROUP BY playerId),
  player_ledger AS (
    SELECT p.id, p.name, p.normalizedName, p.isActive,
      COALESCE(t.total, 0) AS topUp, COALESCE(c.total, 0) AS used,
      COALESCE(t.total, 0) - COALESCE(c.total, 0) + COALESCE(a.total, 0) AS balance
    FROM Player p LEFT JOIN top_ups t ON p.id = t.playerId LEFT JOIN charges c ON p.id = c.playerId
    LEFT JOIN adjustments a ON p.id = a.playerId
  )
`;
// MySQL aggregates BIGINT as DECIMAL. Transfer whole rupiah as strings to preserve precision.
const playerColumns = Prisma.sql`p.id, p.name, p.isActive, CAST(p.topUp AS CHAR) AS topUp,
  CAST(p.used AS CHAR) AS used, CAST(p.balance AS CHAR) AS balance`;
type LedgerRow = {
  id: string;
  name: string;
  isActive: boolean | number;
  topUp: string;
  used: string;
  balance: string;
};

function mapPlayer({ id, name, isActive, topUp, used, balance }: LedgerRow) {
  return {
    id,
    name,
    isActive: Boolean(isActive),
    topUp: BigInt(topUp),
    used: BigInt(used),
    balance: BigInt(balance),
  };
}

export async function playerLedger(client: QueryClient) {
  const rows = await client.$queryRaw<LedgerRow[]>`
    WITH ${playerLedgerCte}
    SELECT ${playerColumns} FROM player_ledger p ORDER BY p.normalizedName, p.id
  `;
  return rows.map(mapPlayer);
}

function arrearsFrom(players: Awaited<ReturnType<typeof playerLedger>>) {
  return players
    .filter(({ balance }) => balance < 0n)
    .sort((a, b) =>
      a.balance === b.balance
        ? a.name.localeCompare(b.name, 'id')
        : a.balance < b.balance
          ? -1
          : 1,
    );
}

export async function getDashboard() {
  const today = parseDate(todayJakarta())!;
  const start = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1),
  );
  const end = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1),
  );
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1),
    );
    return {
      key: dateKey(date).slice(0, 7),
      label: monthLabel.format(date),
      inflow: 0n,
      outflow: 0n,
    };
  });

  return readDatabase('dashboard', async () => {
    const rows = await db().$queryRaw<
      {
        inflow: string;
        outflow: string;
        arrearsTotal: string;
        arrearsCount: bigint;
        monthKey: string | null;
        monthIn: string | null;
        monthOut: string | null;
      }[]
    >`
      WITH ${playerLedgerCte}, cash_totals AS (
        SELECT COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) AS inflow,
          COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) AS outflow
        FROM CashTransaction
      ), arrears AS (
        SELECT COALESCE(SUM(-balance), 0) AS total, COUNT(*) AS players FROM player_ledger WHERE balance < 0
      ), monthly AS (
        SELECT DATE_FORMAT(transactionDate, '%Y-%m') AS monthKey,
          SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END) AS inflow,
          SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END) AS outflow
        FROM CashTransaction WHERE transactionDate >= ${start} AND transactionDate < ${end} GROUP BY monthKey
      )
      SELECT CAST(c.inflow AS CHAR) AS inflow, CAST(c.outflow AS CHAR) AS outflow,
        CAST(a.total AS CHAR) AS arrearsTotal, a.players AS arrearsCount, m.monthKey,
        CAST(m.inflow AS CHAR) AS monthIn, CAST(m.outflow AS CHAR) AS monthOut
      FROM cash_totals c CROSS JOIN arrears a LEFT JOIN monthly m ON TRUE
    `;
    const monthByKey = new Map(months.map((month) => [month.key, month]));
    for (const row of rows) {
      const month = row.monthKey && monthByKey.get(row.monthKey);
      if (month) {
        month.inflow = BigInt(row.monthIn ?? '0');
        month.outflow = BigInt(row.monthOut ?? '0');
      }
    }
    const [totals] = rows;
    const inflow = BigInt(totals.inflow);
    const outflow = BigInt(totals.outflow);
    return {
      inflow,
      outflow,
      balance: inflow - outflow,
      arrearsTotal: BigInt(totals.arrearsTotal),
      arrearsCount: Number(totals.arrearsCount),
      months: months.map((month) => ({
        label: month.label,
        inflow: month.inflow.toString(),
        outflow: month.outflow.toString(),
      })),
    };
  });
}

const CASH_FLOW_PAGE_SIZE = 5;

export async function getCashFlow(page: number) {
  return readDatabase('cash_flow', async () => {
    const rows = await db().cashTransaction.findMany({
      orderBy: [
        { transactionDate: 'desc' },
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      skip: (page - 1) * CASH_FLOW_PAGE_SIZE,
      take: CASH_FLOW_PAGE_SIZE + 1,
      select: {
        id: true,
        transactionDate: true,
        type: true,
        category: true,
        amount: true,
        deposit: { select: { player: { select: { name: true } } } },
      },
    });
    return {
      rows: rows.slice(0, CASH_FLOW_PAGE_SIZE),
      more: rows.length > CASH_FLOW_PAGE_SIZE,
    };
  });
}

export async function getArrears() {
  return readDatabase('arrears', async () => {
    const players = arrearsFrom(await playerLedger(db()));
    return {
      total: sum(players.map(({ balance }) => -balance)),
      players: players.map(({ id, name, balance }) => ({
        id,
        name,
        amount: (-balance).toString(),
      })),
    };
  });
}

export async function getActivePlayers() {
  return readDatabase('active_players', () =>
    db().player.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: [{ normalizedName: 'asc' }, { id: 'asc' }],
    }),
  );
}

export async function getSessions(date: Date) {
  const sessions = await readDatabase('mabar_history', () =>
    db().mabarSession.findMany({
      where: { sessionDate: date },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        details: {
          orderBy: { player: { normalizedName: 'asc' } },
          include: { player: { select: { name: true } } },
        },
        receipt: { select: { amount: true } },
      },
    }),
  );
  const rows = sessions.map((session) => ({
    ...session,
    charges: sum(session.details.map(({ amount }) => amount)),
    participants: new Set(session.details.map(({ playerId }) => playerId)).size,
    collected: session.receipt?.amount ?? 0n,
  }));
  return {
    rows,
    charges: sum(rows.map(({ charges }) => charges)),
    collected: sum(rows.map(({ collected }) => collected)),
    participants: new Set(
      rows.flatMap(({ details }) => details.map(({ playerId }) => playerId)),
    ).size,
  };
}

const HISTORY_PAGE_SIZE = 5;
export type PlayerHistoryKind = 'TOP_UP' | 'DEPOSIT' | 'CASH' | 'ADJUSTMENT';

export async function getPlayerBalances(
  query: string,
  id: string,
  page: number,
) {
  return readDatabase('player_balances', async () => {
    const offset = (page - 1) * HISTORY_PAGE_SIZE;
    const rows = await db().$queryRaw<
      (LedgerRow & {
        historyId: string | null;
        entryDate: Date | null;
        amount: string | null;
        label: string | null;
        kind: PlayerHistoryKind | null;
        quantity: number | null;
      })[]
    >`
      WITH ${playerLedgerCte}, player_history AS (
        SELECT d.id, d.transactionDate AS entryDate, d.amount, 'Top-up deposit' AS label, 'TOP_UP' AS kind, NULL AS quantity, d.createdAt
        FROM DepositTransaction d WHERE d.playerId = ${id}
        UNION ALL
        SELECT d.id, s.sessionDate, d.amount, 'Patungan mabar', s.paymentMethod, d.quantity, s.createdAt
        FROM MabarDetail d JOIN MabarSession s ON d.sessionId = s.id WHERE d.playerId = ${id}
        UNION ALL
        SELECT a.id, a.adjustmentDate, a.amount, 'Penyesuaian saldo historis', 'ADJUSTMENT', NULL, a.createdAt
        FROM BalanceAdjustment a WHERE a.playerId = ${id}
        ORDER BY entryDate DESC, createdAt DESC, id DESC LIMIT ${HISTORY_PAGE_SIZE + 1} OFFSET ${offset}
      )
      SELECT ${playerColumns}, h.id AS historyId, h.entryDate, CAST(h.amount AS CHAR) AS amount, h.label, h.kind, h.quantity
      FROM player_ledger p LEFT JOIN player_history h ON p.id = ${id}
      ORDER BY p.normalizedName, p.id, h.entryDate DESC, h.createdAt DESC, h.id DESC
    `;
    const search = normalizeName(query);
    const matches = [
      ...new Map(rows.map((row) => [row.id, mapPlayer(row)])).values(),
    ].filter(({ name }) => normalizeName(name).includes(search));
    const player = matches.find((row) => row.id === id);
    const entries = player
      ? rows.filter((row) => row.id === id && row.historyId !== null)
      : [];
    const history = entries
      .slice(0, HISTORY_PAGE_SIZE)
      .map(({ historyId, entryDate, amount, label, kind, quantity }) => ({
        id: historyId!,
        date: dateKey(entryDate!),
        amount: BigInt(amount!),
        label: label!,
        kind: kind!,
        quantity,
      }));
    return {
      matches,
      player,
      history,
      more: entries.length > HISTORY_PAGE_SIZE,
    };
  });
}
