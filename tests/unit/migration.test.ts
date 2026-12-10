import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { makePlan, rebuildPolicy, reviewSchema } from "../../scripts/migration/plan";
import { headers, readSource, type Sheet } from "../../scripts/migration/source";
import { approvedFixture, fixtureDate, legacyFixture, player, rebuildFixture, rebuildReview, sampleRow } from "../fixtures/legacy";

describe("legacy source and reconciliation", () => {
  it("reads XLSX and four CSV exports with the same dates and ledger totals", async () => {
    const input = legacyFixture();
    const directory = await mkdtemp(join(tmpdir(), "tepokmania-import-"));
    const workbook = new ExcelJS.Workbook();
    for (const sheet of Object.keys(headers) as Sheet[]) {
      const rows = input.rows.filter((row) => row.sheet === sheet).map((row) => row.cells.map(({ value }) => value));
      const tab = workbook.addWorksheet(sheet);
      tab.addRow([...headers[sheet]]);
      for (const row of rows) tab.addRow(row.map((value) => value === fixtureDate ? new Date(fixtureDate + "T00:00:00Z") : value));
      await writeFile(join(directory, `${sheet}.csv`), [[...headers[sheet]], ...rows].map((row) => row.join(",")).join("\r\n"));
    }
    const ref = workbook.getWorksheet("Deposit_Pemain")!;
    ref.getCell("D2").value = { formula: "B2-C2", result: 86500 };
    workbook.addWorksheet("Old_data").addRow(["Archived duplicate"]);
    const path = join(directory, "fixture.xlsx");
    await workbook.xlsx.writeFile(path);

    const xlsx = await readSource({ xlsx: path });
    const csv = await readSource({ csvDir: directory });
    expect(xlsx.extraSheets).toBe(1);
    expect(xlsx.rows[0].cells[3]).toMatchObject({ formula: true, value: 86500 });
    expect(xlsx.rows).toHaveLength(csv.rows.length);
    expect(approvedFixture(xlsx).totals).toEqual(approvedFixture(csv).totals);
    expect(approvedFixture(xlsx).sessions.map(({ date }) => date)).toEqual([fixtureDate, fixtureDate]);
    expect(approvedFixture(xlsx).ready).toBe(true);
  });

  it("holds cash pending owner confirmation and keeps legacy quantities unknown without proof", () => {
    const pending = makePlan(legacyFixture());
    expect(pending.ready).toBe(false);
    expect(pending.totals).toMatchObject({ reconstructedCash: 10000n, unconfirmedMabar: 9000n, depositUsage: 13500n });
    expect(pending.sessions.flatMap(({ details }) => details.map(({ quantity }) => quantity))).toEqual([null, null]);
    const approved = approvedFixture();
    expect(approved.ready).toBe(true);
    expect(approved.totals).toMatchObject({ reconstructedCash: 19000n, legacyDashboardCash: 10000n, depositUsage: 13500n });
    expect(approved.players[0].loggedBalance).toBe(86500n);
    expect(approved.sessions.flatMap(({ details }) => details.map(({ quantity }) => quantity))).toEqual([3, null]);
    expect(approvedFixture().approvalDigest).toBe(approved.approvalDigest);
  });

  it("requires review of reversed columns, duplicate players and changed balances", () => {
    const input = legacyFixture([sampleRow("Data_Mabar", 4, "MB-1", player, fixtureDate, 13500, "Deposit")]);
    const row = input.rows.find(({ sheet }) => sheet === "Log_Kas_Keluar")!;
    [row.cells[0], row.cells[1]] = [row.cells[1], row.cells[0]];
    const pending = makePlan(input);
    expect(pending.findings.map(({ code }) => code)).toEqual(expect.arrayContaining([
      "EXPENSE_COLUMNS_REVERSED", "POSSIBLE_DUPLICATE_ROWS", "SESSION_REPEATS_PLAYER", "REFERENCE_DIFFERS_FROM_LOGS",
    ]));
    const cash = pending.sessions.find(({ method }) => method === "CASH")!;
    const resolved = makePlan(input, reviewSchema.parse({
      repairs: { "Log_Kas_Keluar:2": { action: "swap-expense-date-description", reason: "Synthetic swap verified" } },
      duplicate: { "Data_Mabar:2": "First session", "Data_Mabar:4": "Second session" },
      sessions: {
        "Data_Mabar:2": { group: "first", reason: "Synthetic first session" },
        "Data_Mabar:4": { group: "second", reason: "Synthetic second session" },
      },
      cash: { [cash.key]: "Synthetic receipt confirmed" },
      balances: { "pemain migrasi": "Synthetic balance discrepancy accepted" },
    }));
    expect(resolved.ready).toBe(true);
    expect(resolved.sessions).toHaveLength(3);
    expect(new Set(resolved.sessions.map(({ id }) => id)).size).toBe(3);
    expect(resolved.totals.reconstructedCash).toBe(19000n);
    expect(resolved.players[0].loggedBalance).toBe(73000n);
    expect(resolved.approvalDigest).not.toBe(pending.approvalDigest);
  });

  it("reports invalid dates and missing players without rewriting source rows", () => {
    const input = legacyFixture([
      sampleRow("Log_Deposit", 3, "2023-02-29", "Pemain luar", 1),
      sampleRow("Log_Deposit", 4, fixtureDate, player, "0"),
    ]);
    const before = JSON.stringify(input);
    const result = makePlan(input);
    expect(result.ready).toBe(false);
    expect(result.findings.map(({ code }) => code)).toEqual(expect.arrayContaining(["INVALID_DEPOSIT", "PLAYER_MISSING_FROM_REFERENCE"]));
    expect(result.deposits).toHaveLength(1);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("resolves only the approved reference discrepancies and keeps unknowns, provenance and arrears", () => {
    const { source, pending } = rebuildFixture();
    expect(pending.findings).toContainEqual(expect.objectContaining({ level: "blocking", code: "REFERENCE_DIFFERS_FROM_LOGS" }));
    const approved = makePlan(source, rebuildReview(pending));
    expect(approved.ready).toBe(true);
    expect(approved.reconciliation).toMatchObject({ status: "approved", digest: pending.reconciliation.digest });
    expect(approved.approvalDigest).not.toBe(pending.approvalDigest);
    expect(approved.findings).toContainEqual(expect.objectContaining({ level: "warning", resolution: rebuildPolicy, code: "REFERENCE_DIFFERS_FROM_LOGS" }));
    expect(approved.findings).toContainEqual(expect.objectContaining({ level: "info", code: "REFERENCE_AMOUNT_MISSING_OR_NONNUMERIC" }));
    expect(approved.reconciliation.players[1]).toMatchObject({
      reference: "Deposit_Pemain:3", original: { balance: null }, originalCells: { balance: { value: "?" } },
      rebuilt: { topUp: 0n, used: 4500n, balance: -4500n, arrears: 4500n }, difference: { balance: null, arrears: null },
      transactions: { depositMabar: [{ ref: "Data_Mabar:4", date: fixtureDate, amount: 4500n }] },
    });
    expect(approved.reconciliation.impact.balance).toMatchObject({ comparablePlayers: 1, unknownReferences: 1, difference: 0n, rebuiltTotal: 82000n });
    expect(approved.reconciliation.completeness.possibleMissingTopUpOrOpeningBalance).toEqual([
      { key: "pemain tunggakan", reference: "Deposit_Pemain:3", topUpDifference: -10000n },
    ]);
    expect(approved.totals).toMatchObject({ reconstructedCash: 19000n, arrears: 4500n, depositRows: 1, mabarLines: 3, expenseRows: 1 });
    expect(approved.rows).toEqual(pending.rows);
  });

  it("rejects stale workbook or reconciliation digests and retains independent blockers", () => {
    const { source, pending } = rebuildFixture();
    const review = rebuildReview(pending);
    const editedWorkbook = { ...source, digest: "a".repeat(64) };
    const updatedReview = { ...review, tariffs: {} };
    for (const changed of [makePlan(editedWorkbook, review), makePlan(source, updatedReview)]) {
      expect(changed.ready).toBe(false);
      expect(changed.findings).toContainEqual(expect.objectContaining({ level: "blocking", code: "REBUILD_APPROVAL_DIGEST_MISMATCH" }));
    }

    const unconfirmedCash = makePlan(source);
    expect(unconfirmedCash.reconciliation.completeness.unconfirmedCashRefs).toEqual(["Data_Mabar:3"]);
    const blocked = makePlan(source, rebuildReview(unconfirmedCash));
    expect(blocked.ready).toBe(false);
    expect(blocked.findings.filter(({ level }) => level === "blocking").map(({ code }) => code)).toEqual([
      "CASH_CONFIRMATION_REQUIRED", "REFERENCE_DIFFERS_FROM_LOGS",
    ]);
    expect(reviewSchema.safeParse({ ...review, rebuild: { ...review.rebuild, approvedByOwner: false } }).success).toBe(false);
    expect(reviewSchema.safeParse({ ...review, rebuild: { ...review.rebuild, verification: {} } }).success).toBe(false);
  });
});
