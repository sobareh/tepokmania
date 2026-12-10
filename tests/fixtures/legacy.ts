import { headers, sha, type Cell, type ImportSource, type Sheet, type SourceRow } from "../../scripts/migration/source";
import { makePlan, rebuildPolicy, reviewSchema, type ImportPlan } from "../../scripts/migration/plan";

export const fixtureDate = "2024-02-29";
export const player = "Pemain Migrasi";

export function sampleRow(sheet: Sheet, row: number, ...cells: Cell[]): SourceRow {
  return { sheet, row, cells: Array.from({ length: headers[sheet].length }, (_, index) => ({ value: cells[index] ?? null })) };
}

export function legacyFixture(extra: SourceRow[] = []): ImportSource {
  const rows = [
    sampleRow("Deposit_Pemain", 2, player, 100000, 13500, 86500),
    sampleRow("Log_Deposit", 2, fixtureDate, player, 100000),
    sampleRow("Data_Mabar", 2, "MB-1", player, fixtureDate, 13500, "Deposit"),
    sampleRow("Data_Mabar", 3, "MB-2", player, fixtureDate, 9000, "Cash"),
    sampleRow("Log_Kas_Keluar", 2, fixtureDate, "Pembelian kok sintetis", 90000),
    ...extra,
  ];
  return { digest: sha(JSON.stringify(rows)), rows, hashes: {}, extraSheets: 0 };
}

export function approvedFixture(source = legacyFixture()) {
  const first = makePlan(source);
  const cash = first.sessions.find(({ method }) => method === "CASH")!;
  const deposit = first.sessions.find(({ method }) => method === "DEPOSIT")!;
  return makePlan(source, reviewSchema.parse({
    cash: { [cash.key]: "Synthetic receipt confirmed" },
    tariffs: { [deposit.key]: { tariff: "4500", evidence: "Synthetic tariff fixture" } },
  }));
}

export function rebuildFixture() {
  const arrearsPlayer = "Pemain Tunggakan";
  const source = legacyFixture([
    sampleRow("Deposit_Pemain", 3, arrearsPlayer, 10000, 0, "?"),
    sampleRow("Data_Mabar", 4, "MB-3", arrearsPlayer, fixtureDate, 4500, "Deposit"),
  ]);
  return { source, pending: approvedFixture(source) };
}

export function rebuildReview(plan: ImportPlan) {
  return reviewSchema.parse({ ...plan.review, rebuild: {
    policy: rebuildPolicy, approvedByOwner: true, sourceDigest: plan.sourceDigest, reconciliationDigest: plan.reconciliation.digest,
    verification: { transactionLogs: "Synthetic logs verified", openingBalances: "Synthetic ledger starts at zero", payments: "Synthetic receipt verified" },
  } });
}
