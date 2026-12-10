import { z } from "zod";
import { dateKey, normalizeName, parseDate } from "@/lib/format";
import { compareLedger } from "./reconciliation";
import { canonical, rowDigest, rowRef, sha, type Cell, type ImportSource } from "./source";

const reason = z.string().trim().min(1).max(500);
const reasons = z.record(z.string(), reason).default({});
const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const rebuildPolicy = "REBUILD_FROM_TRANSACTION_LOGS" as const;
export const reviewSchema = z.strictObject({
  repairs: z.record(z.string(), z.strictObject({ action: z.literal("swap-expense-date-description"), reason })).default({}),
  exclude: reasons,
  duplicate: reasons,
  players: z.record(z.string(), z.strictObject({ name: z.string().trim().min(1).max(80), reason })).default({}),
  sessions: z.record(z.string(), z.strictObject({ group: z.string().trim().min(1).max(80), reason })).default({}),
  cash: reasons,
  tariffs: z.record(z.string(), z.strictObject({ tariff: z.string().regex(/^[1-9][0-9]{0,6}$/).refine((value) => Number(value) <= 1_000_000), evidence: reason })).default({}),
  balances: reasons,
  rebuild: z.strictObject({
    policy: z.literal(rebuildPolicy),
    approvedByOwner: z.literal(true),
    sourceDigest: digest,
    reconciliationDigest: digest,
    verification: z.strictObject({ transactionLogs: reason, openingBalances: reason, payments: reason }),
  }).optional(),
});
export type Review = z.output<typeof reviewSchema>;
type Finding = { level: "blocking" | "reviewed" | "info" | "warning"; code: string; refs: string[]; detail?: string; resolution?: typeof rebuildPolicy };
type Entry = { ref: string; date: string; amount: bigint };
type Deposit = Entry & { player: string };
type Expense = Entry & { description: string };
type Detail = Deposit & { legacyId: string; method: "DEPOSIT" | "CASH" };
type Reference = { ref: string; topUp?: bigint; used?: bigint; balance?: bigint };
type Disposition = { ref: string; key: string; digest: string; sheet: string; row: number; disposition: "reference" | "import" | "excluded" | "blocked"; entity?: { type: string; id: string } };

const maxBigInt = 9_223_372_036_854_775_807n;
const isText = (value: Cell): value is string => typeof value === "string";
const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

function text(value: Cell, max: number, preserve = false) {
  if (!isText(value) || !value.trim() || value.length > max || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  return preserve ? value : value.trim().normalize("NFC");
}

function businessDate(value: Cell) {
  if (value instanceof Date && Number.isFinite(value.getTime()) && value.getTime() % 86_400_000 === 0) return dateKey(value);
  if (isText(value) && parseDate(value.trim())) return value.trim();
  return null;
}

function rupiah(value: Cell, reference = false) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return undefined;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const raw = String(value).trim();
  const integer = /^-?[0-9]{1,19}$/.test(raw)
    ? raw
    : /^-?Rp\s*[0-9]{1,3}(?:\.[0-9]{3})+$/i.test(raw) ? raw.replace(/rp\s*|\./gi, "") : null;
  if (integer === null) return undefined;
  const amount = BigInt(integer);
  if (amount < -maxBigInt || amount > maxBigInt || (!reference && amount <= 0n)) return undefined;
  return amount;
}

function group<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const value = key(row);
    const entries = groups.get(value);
    if (entries) entries.push(row);
    else groups.set(value, [row]);
  }
  return groups;
}

export function stableId(...parts: string[]) {
  const hex = sha(canonical(parts));
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function makePlan(source: ImportSource, review: Review = reviewSchema.parse({})) {
  const { rebuild, ...rowReview } = review;
  const findings: Finding[] = [];
  const playerNames = new Map<string, string>();
  const references = new Map<string, Reference>();
  const dispositions = new Map<string, Disposition>();
  const deposits: Deposit[] = [];
  const expenses: Expense[] = [];
  const details: Detail[] = [];
  const decisions = new Set<string>();

  function finding(level: Finding["level"], code: string, refs: string[], detail?: string) {
    findings.push({ level, code, refs, detail });
  }

  function noteDecision<T extends keyof typeof rowReview>(section: T, key: string) {
    const map = rowReview[section];
    if (!Object.hasOwn(map, key)) return undefined;
    decisions.add(`${section}:${key}`);
    return map[key] as (typeof rowReview)[T][string];
  }

  function playerFor(value: Cell, ref: string) {
    const name = text(value, 80);
    if (!name || normalizeName(name).length > 120) {
      finding("blocking", "INVALID_PLAYER", [ref]);
      return null;
    }
    const normalized = normalizeName(name);
    const override = noteDecision("players", normalized) as Review["players"][string] | undefined;
    if (override) {
      const approved = text(override.name, 80);
      if (!approved || normalizeName(approved).length > 120) {
        finding("blocking", "INVALID_PLAYER_MAPPING", [ref]);
        return null;
      }
      const key = normalizeName(approved);
      if (!playerNames.has(key)) playerNames.set(key, approved);
      return key;
    }
    if (!playerNames.has(normalized)) {
      finding("blocking", "PLAYER_MISSING_FROM_REFERENCE", [ref], normalized);
      return null;
    }
    return normalized;
  }

  function place(ref: string, disposition: Disposition["disposition"], entity?: Disposition["entity"]) {
    const row = dispositions.get(ref)!;
    row.disposition = disposition;
    row.entity = entity;
  }

  for (const row of source.rows) {
    const ref = rowRef(row);
    const digest = rowDigest(row);
    dispositions.set(ref, { ref, key: sha(canonical(["tepokmania-google-sheets", ref, digest])), digest, sheet: row.sheet, row: row.row, disposition: "blocked" });
    const excluded = noteDecision("exclude", ref);
    if (excluded) {
      place(ref, "excluded");
      finding("reviewed", "ROW_EXCLUDED", [ref], excluded);
    }
  }

  for (const row of source.rows.filter(({ sheet }) => sheet === "Deposit_Pemain")) {
    const ref = rowRef(row);
    if (dispositions.get(ref)?.disposition === "excluded") continue;
    const [nameCell, ...values] = row.cells;
    const name = text(nameCell.value, 80);
    if (!name || nameCell.formula || normalizeName(name).length > 120) {
      finding("blocking", "INVALID_REFERENCE_PLAYER", [ref]);
      continue;
    }
    const key = normalizeName(name);
    const previous = references.get(key);
    if (previous) {
      finding("blocking", "DUPLICATE_REFERENCE_PLAYER", [previous.ref, ref], key);
      continue;
    }
    const [topUp, used, balance] = values.map(({ value }) => rupiah(value, true));
    references.set(key, { ref, topUp, used, balance });
    playerNames.set(key, name);
    place(ref, "reference", { type: "Player", id: stableId("player", key) });
    if (!values[2].formula) finding("info", "BALANCE_CELL_IS_VALUE", [ref]);
    if (topUp === undefined || used === undefined || balance === undefined) {
      finding("info", "REFERENCE_AMOUNT_MISSING_OR_NONNUMERIC", [ref]);
    }
  }

  for (const row of source.rows.filter(({ sheet }) => sheet !== "Deposit_Pemain")) {
    const ref = rowRef(row);
    if (dispositions.get(ref)?.disposition === "excluded") continue;
    if (row.cells.some(({ formula, unsupported }) => formula || unsupported)) {
      finding("blocking", "TRANSACTION_CELL_FORMULA_OR_UNSUPPORTED", [ref]);
      continue;
    }
    const cells = row.cells.map(({ value }) => value);
    if (row.sheet === "Log_Kas_Keluar") {
      const repair = noteDecision("repairs", ref) as Review["repairs"][string] | undefined;
      const [dateValue, descriptionValue] = repair ? [cells[1], cells[0]] : cells;
      const date = businessDate(dateValue);
      const description = text(descriptionValue, 200, true);
      const amount = rupiah(cells[2]);
      if (!date || !description || amount === undefined) {
        const looksReversed = !!businessDate(cells[1]) && !!text(cells[0], 200, true);
        finding("blocking", looksReversed ? "EXPENSE_COLUMNS_REVERSED" : "INVALID_EXPENSE", [ref],
          looksReversed ? "Review swap-expense-date-description." : undefined);
        continue;
      }
      if (repair) finding("reviewed", "EXPENSE_COLUMNS_SWAPPED", [ref], repair.reason);
      expenses.push({ ref, date, description, amount });
    } else if (row.sheet === "Log_Deposit") {
      const date = businessDate(cells[0]);
      const player = playerFor(cells[1], ref);
      const amount = rupiah(cells[2]);
      if (!date || !player || amount === undefined) finding("blocking", "INVALID_DEPOSIT", [ref]);
      else deposits.push({ ref, date, player, amount });
    } else {
      const legacyId = text(cells[0], 191, true);
      const player = playerFor(cells[1], ref);
      const date = businessDate(cells[2]);
      const amount = rupiah(cells[3]);
      const methodRaw = isText(cells[4]) ? cells[4].trim().toLowerCase() : "";
      const method = methodRaw === "deposit" ? "DEPOSIT" : ["cash", "cash / transfer", "cash/transfer"].includes(methodRaw) ? "CASH" : null;
      if (!legacyId || !player || !date || amount === undefined || !method) finding("blocking", "INVALID_MABAR", [ref]);
      else details.push({ ref, date, player, amount, method, legacyId });
    }
  }

  function checkDuplicate(entries: Entry[][]) {
    for (const duplicates of entries.filter((entries) => entries.length > 1)) {
      const refs = duplicates.map(({ ref }) => ref);
      const reviewed = refs.map((ref) => noteDecision("duplicate", ref));
      if (reviewed.every(Boolean)) finding("reviewed", "DUPLICATE_ROWS_KEPT", refs);
      else finding("blocking", "POSSIBLE_DUPLICATE_ROWS", refs);
    }
  }

  checkDuplicate([...group(deposits, (row) => canonical([row.date, row.player, row.amount])).values()]);
  checkDuplicate([...group(expenses, (row) => canonical([row.date, row.description, row.amount])).values()]);
  checkDuplicate([...group(details, (row) => canonical([row.legacyId, row.date, row.method, row.player, row.amount])).values()]);
  const byReference = group(details, ({ legacyId }) => legacyId);
  const sessions = [];
  for (const [legacyId, rows] of byReference) {
    const signature = (row: Detail) => canonical([row.date, row.method]);
    const partitions = group(rows, signature);
    const repeated = [...partitions.values()].some((entries) => new Set(entries.map(({ player }) => player)).size !== entries.length);
    const collision = partitions.size > 1 || repeated;
    const wrapped = rows.map((row) => ({ row, decision: noteDecision("sessions", row.ref) as Review["sessions"][string] | undefined }));
    if ((collision || wrapped.some(({ decision }) => decision)) && wrapped.some(({ decision }) => !decision)) {
      finding("blocking", "AMBIGUOUS_SESSION", rows.map(({ ref }) => ref), legacyId);
    }
    const labels = group(wrapped, ({ decision }) => decision?.group ?? "");
    for (const assignments of labels.values()) {
      if (new Set(assignments.map(({ row }) => signature(row))).size > 1 && assignments.some(({ decision }) => decision)) {
        finding("blocking", "SESSION_GROUP_MIXES_DATE_OR_METHOD", assignments.map(({ row }) => row.ref), legacyId);
      }
    }
    const proposed = group(wrapped, ({ row, decision }) => canonical([row.date, row.method, decision?.group ?? ""]));
    for (const [partition, assignments] of proposed) {
      const lines = assignments.map(({ row }) => row);
      const first = lines[0];
      const refs = lines.map(({ ref }) => ref);
      const key = sha(canonical([legacyId, partition]));
      const id = stableId("session", key);
      if (new Set(lines.map(({ player }) => player)).size !== lines.length) finding("blocking", "SESSION_REPEATS_PLAYER", refs, key);
      const cashConfirmed = first.method === "CASH" ? !!noteDecision("cash", key) : false;
      if (first.method === "CASH" && !cashConfirmed) finding("blocking", "CASH_CONFIRMATION_REQUIRED", refs, key);
      const verifiedTariff = noteDecision("tariffs", key) as Review["tariffs"][string] | undefined;
      const tariff = verifiedTariff ? BigInt(verifiedTariff.tariff) : null;
      const receipt = sum(lines.map(({ amount }) => amount));
      if (first.method === "CASH" && receipt > maxBigInt) finding("blocking", "SESSION_AMOUNT_OUT_OF_RANGE", refs, key);
      const sessionDetails = lines.map((line) => {
        const detailId = stableId("mabar-row", dispositions.get(line.ref)!.key);
        place(line.ref, "import", { type: "MabarDetail", id: detailId });
        const units = tariff && line.amount % tariff === 0n ? line.amount / tariff : null;
        return { ...line, id: detailId, quantity: units !== null && units <= 2_147_483_647n ? Number(units) : null };
      });
      sessions.push({ id, key, legacyId, date: first.date, method: first.method, tariff, cashConfirmed, receipt, details: sessionDetails });
    }
  }

  const topUp = group(deposits, ({ player }) => player);
  const use = group(details.filter(({ method }) => method === "DEPOSIT"), ({ player }) => player);
  const players = [...playerNames].map(([key, name]) => {
    const loggedTopUp = sum((topUp.get(key) ?? []).map(({ amount }) => amount));
    const loggedUse = sum((use.get(key) ?? []).map(({ amount }) => amount));
    const loggedBalance = loggedTopUp - loggedUse;
    const reference = references.get(key);
    const diff = {
      topUp: reference?.topUp === undefined ? null : loggedTopUp - reference.topUp,
      used: reference?.used === undefined ? null : loggedUse - reference.used,
      balance: reference?.balance === undefined ? null : loggedBalance - reference.balance,
    };
    if (reference && Object.values(diff).some((value) => value !== 0n)) {
      const acknowledged = noteDecision("balances", key);
      finding(acknowledged ? "reviewed" : "blocking", "REFERENCE_DIFFERS_FROM_LOGS", [reference.ref], key);
    }
    return { id: stableId("player", key), key, name, loggedTopUp, loggedUse, loggedBalance, reference, diff };
  });

  const depositRows = deposits.map((row) => {
    const key = dispositions.get(row.ref)!.key;
    const id = stableId("deposit", key);
    place(row.ref, "import", { type: "DepositTransaction", id });
    return { ...row, id, key };
  });
  const expenseRows = expenses.map((row) => {
    const key = dispositions.get(row.ref)!.key;
    const id = stableId("expense", key);
    place(row.ref, "import", { type: "CashTransaction", id });
    return { ...row, id, key };
  });
  for (const [section, values] of Object.entries(rowReview)) {
    for (const key of Object.keys(values)) {
      if (!decisions.has(`${section}:${key}`)) finding("blocking", "UNUSED_REVIEW_DECISION", [], `${section}:${key}`);
    }
  }
  const cash = {
    deposits: sum(deposits.map(({ amount }) => amount)),
    confirmedMabar: sum(sessions.filter(({ cashConfirmed }) => cashConfirmed).map(({ receipt }) => receipt)),
    unconfirmedMabar: sum(sessions.filter(({ method, cashConfirmed }) => method === "CASH" && !cashConfirmed).map(({ receipt }) => receipt)),
    out: sum(expenses.map(({ amount }) => amount)),
  };
  const totals = {
    ...cash, legacyDashboardCash: cash.deposits - cash.out, reconstructedCash: cash.deposits + cash.confirmedMabar - cash.out,
    depositUsage: sum(players.map(({ loggedUse }) => loggedUse)),
    arrears: sum(players.filter(({ loggedBalance }) => loggedBalance < 0n).map(({ loggedBalance }) => -loggedBalance)),
    players: players.length, sessions: sessions.length, mabarLines: details.length, depositRows: deposits.length, expenseRows: expenses.length,
  };
  const beforeApproval = { version: 1, sourceDigest: source.digest, review: rowReview, players, deposits: depositRows, expenses: expenseRows, sessions, rows: [...dispositions.values()], totals, findings };
  const comparison = compareLedger(source, beforeApproval);
  const reconciliationDigest = sha(canonical({ version: 1, beforeApproval, comparison }));
  const matches = rebuild?.sourceDigest === source.digest && rebuild.reconciliationDigest === reconciliationDigest;
  const logBlockers = findings.some(({ level, code }) => level === "blocking" && code !== "REFERENCE_DIFFERS_FROM_LOGS");
  const usesIndividualBalanceDecisions = Object.keys(rowReview.balances).length > 0;
  const approved = matches && !logBlockers && !usesIndividualBalanceDecisions;
  const finalFindings: Finding[] = approved ? findings.map((item) =>
    item.level === "blocking" && item.code === "REFERENCE_DIFFERS_FROM_LOGS"
      ? { ...item, level: "warning", resolution: rebuildPolicy } : item,
  ) : [...findings];
  if (rebuild && !matches) {
    finalFindings.push({ level: "blocking", code: "REBUILD_APPROVAL_DIGEST_MISMATCH", refs: [] });
  }
  if (rebuild && usesIndividualBalanceDecisions) {
    finalFindings.push({ level: "blocking", code: "REBUILD_CONFLICTS_WITH_INDIVIDUAL_BALANCE_DECISIONS", refs: [] });
  }
  const plan = { ...beforeApproval, review, findings: finalFindings };
  return {
    ...plan, approvalDigest: sha(canonical(plan)), ready: !finalFindings.some(({ level }) => level === "blocking"),
    reconciliation: { ...comparison, digest: reconciliationDigest, policy: rebuildPolicy,
      status: approved ? "approved" : rebuild ? "blocked" : "awaiting-owner-approval" },
  };
}

export type ImportPlan = ReturnType<typeof makePlan>;
