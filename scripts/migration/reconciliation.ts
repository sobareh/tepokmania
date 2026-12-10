import { rowRef, type ImportSource } from "./source";

type Player = {
  key: string;
  name: string;
  loggedTopUp: bigint;
  loggedUse: bigint;
  loggedBalance: bigint;
  reference?: { ref: string; topUp?: bigint; used?: bigint; balance?: bigint };
};
type Entry = { ref: string; date: string; amount: bigint };
type PlayerEntry = Entry & { player: string };
type Session = { method: "DEPOSIT" | "CASH"; cashConfirmed: boolean; details: PlayerEntry[] };
const arrears = (balance: bigint) => balance < 0n ? -balance : 0n;
const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

function transactionIndex(deposits: PlayerEntry[], sessions: Session[]) {
  const index = new Map<string, { topUps: Entry[]; depositMabar: Entry[]; cashMabar: (Entry & { confirmed: boolean })[] }>();
  const playerRows = (key: string) => {
    const existing = index.get(key);
    if (existing) return existing;
    const rows = { topUps: [], depositMabar: [], cashMabar: [] };
    index.set(key, rows);
    return rows;
  };
  for (const { player, ...row } of deposits) playerRows(player).topUps.push(row);
  for (const session of sessions) {
    for (const { player, ref, date, amount } of session.details) {
      const row = { ref, date, amount };
      const transactions = playerRows(player);
      if (session.method === "DEPOSIT") transactions.depositMabar.push(row);
      else transactions.cashMabar.push({ ...row, confirmed: session.cashConfirmed });
    }
  }
  return index;
}

function coverage(rows: Entry[]) {
  const dates = rows.map(({ date }) => date).sort();
  return { count: rows.length, firstDate: dates[0] ?? null, lastDate: dates.at(-1) ?? null };
}

export function compareLedger(source: ImportSource, input: {
  players: Player[];
  deposits: PlayerEntry[];
  sessions: Session[];
  expenses: Entry[];
  totals: { deposits: bigint; confirmedMabar: bigint; unconfirmedMabar: bigint; out: bigint; reconstructedCash: bigint };
}) {
  const originals = new Map(source.rows.filter(({ sheet }) => sheet === "Deposit_Pemain").map((row) => [rowRef(row), row.cells]));
  const transactionRows = transactionIndex(input.deposits, input.sessions);
  const players = input.players.map((player) => {
    const ref = player.reference;
    const cells = ref ? originals.get(ref.ref) : undefined;
    const original = {
      topUp: ref?.topUp ?? null, used: ref?.used ?? null, balance: ref?.balance ?? null,
      arrears: ref?.balance === undefined ? null : arrears(ref.balance),
    };
    const rebuilt = {
      topUp: player.loggedTopUp, used: player.loggedUse, balance: player.loggedBalance, arrears: arrears(player.loggedBalance),
    };
    const difference = (key: keyof typeof rebuilt) => original[key] === null ? null : rebuilt[key] - original[key];
    const legacyBalanceFromComponents = original.topUp === null || original.used === null ? null : original.topUp - original.used;

    return {
      key: player.key, name: player.name, reference: ref?.ref ?? null,
      originalCells: { topUp: cells?.[1] ?? null, used: cells?.[2] ?? null, balance: cells?.[3] ?? null },
      original, rebuilt,
      difference: { topUp: difference("topUp"), used: difference("used"), balance: difference("balance"), arrears: difference("arrears") },
      transactions: transactionRows.get(player.key) ?? { topUps: [], depositMabar: [], cashMabar: [] },
      completenessSignals: {
        referenceTopUpAboveLogs: original.topUp === null ? null : original.topUp > rebuilt.topUp,
        referenceUsageAboveLogs: original.used === null ? null : original.used > rebuilt.used,
        referenceBalanceMatchesItsComponents: original.balance === null || legacyBalanceFromComponents === null
          ? null : original.balance === legacyBalanceFromComponents,
      },
    };
  });

  function impact(key: keyof (typeof players)[number]["rebuilt"]) {
    const comparable = players.filter(({ original }) => original[key] !== null);
    const originalKnownTotal = comparable.length ? sum(comparable.map(({ original }) => original[key]!)) : null;
    const rebuiltComparableTotal = comparable.length ? sum(comparable.map(({ rebuilt }) => rebuilt[key])) : null;
    return {
      comparablePlayers: comparable.length, unknownReferences: players.length - comparable.length, originalKnownTotal,
      rebuiltComparableTotal, difference: originalKnownTotal === null ? null : rebuiltComparableTotal! - originalKnownTotal,
      rebuiltTotal: sum(players.map(({ rebuilt }) => rebuilt[key])),
    };
  }
  const { deposits, confirmedMabar, unconfirmedMabar, out, reconstructedCash } = input.totals;
  return {
    players,
    impact: { topUp: impact("topUp"), used: impact("used"), balance: impact("balance"), arrears: impact("arrears") },
    cash: { topUps: deposits, confirmedCashMabar: confirmedMabar, unconfirmedCashMabar: unconfirmedMabar, expenses: out, balance: reconstructedCash },
    completeness: {
      topUps: coverage(input.deposits),
      depositMabar: coverage(input.sessions.filter(({ method }) => method === "DEPOSIT").flatMap(({ details }) => details)),
      cashMabar: coverage(input.sessions.filter(({ method }) => method === "CASH").flatMap(({ details }) => details)),
      expenses: coverage(input.expenses),
      possibleMissingTopUpOrOpeningBalance: players.filter(({ completenessSignals }) => completenessSignals.referenceTopUpAboveLogs)
        .map(({ key, reference, difference }) => ({ key, reference, topUpDifference: difference.topUp })),
      unconfirmedCashRefs: input.sessions.filter(({ method, cashConfirmed }) => method === "CASH" && !cashConfirmed)
        .flatMap(({ details }) => details.map(({ ref }) => ref)),
    },
  };
}
