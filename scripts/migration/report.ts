import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, relative, resolve, isAbsolute } from "node:path";
import { canonical, type ImportSource } from "./source";
import type { ImportPlan } from "./plan";

function csv(value: unknown) {
  let text = value instanceof Date ? value.toISOString() : String(value ?? "");
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@\t\r\n]/u.test(value)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function table(rows: unknown[][]) {
  return rows.map((row) => row.map(csv).join(",")).join("\r\n") + "\r\n";
}

async function outputDirectory(requested: string | undefined, digest: string) {
  const workspace = await realpath(".");
  const root = join(workspace, ".tepokmania");
  await mkdir(root, { recursive: true, mode: 0o700 });
  if (await realpath(root) !== root) throw new Error("Report directory must not use a junction.");
  const base = join(root, "migration");
  await mkdir(base, { recursive: true, mode: 0o700 });
  if (await realpath(base) !== base) throw new Error("Report directory must not use a junction.");
  const directory = requested ? resolve(requested) : join(base, `${new Date().toISOString().replace(/[:.]/g, "-")}-${digest.slice(0, 12)}`);
  const path = relative(base, directory);
  if (!path || isAbsolute(path) || path.startsWith("..") || /[/\\]/.test(path)) {
    throw new Error("Report directory must be a new direct child of .tepokmania/migration.");
  }
  await mkdir(directory, { mode: 0o700 });
  return directory;
}

export async function writeReport(source: ImportSource, plan: ImportPlan, requested?: string) {
  const directory = await outputDirectory(requested, source.digest);
  async function put(name: string, value: string) {
    await writeFile(join(directory, name), value, { encoding: "utf8", flag: "wx", mode: 0o600 });
  }
  const normalized = JSON.parse(canonical({ ...plan, sourceFiles: source.hashes, extraSheets: source.extraSheets, sourceRows: source.rows }));
  await put("reconciliation.json", JSON.stringify(normalized, null, 2) + "\n");
  await put("players.csv", table([
    ["Reference row", "Player", "Original top-up cell", "Original usage cell", "Original balance cell",
      "Reference top-up", "Rebuilt top-up", "Top-up difference", "Reference usage", "Rebuilt usage", "Usage difference",
      "Reference balance", "Rebuilt balance", "Balance difference", "Reference arrears", "Rebuilt arrears", "Arrears difference",
      "Top-up rows", "Deposit mabar rows", "Cash mabar rows"],
    ...plan.reconciliation.players.map(({ name, reference, originalCells, original, rebuilt, difference, transactions }) =>
      [reference, name, originalCells.topUp?.value, originalCells.used?.value, originalCells.balance?.value,
        original.topUp, rebuilt.topUp, difference.topUp, original.used, rebuilt.used, difference.used,
        original.balance, rebuilt.balance, difference.balance, original.arrears, rebuilt.arrears, difference.arrears,
        transactions.topUps.map(({ ref }) => ref).join("; "), transactions.depositMabar.map(({ ref }) => ref).join("; "),
        transactions.cashMabar.map(({ ref }) => ref).join("; ")]),
  ]));
  await put("findings.csv", table([
    ["Level", "Code", "Source references", "Detail", "Resolution"],
    ...plan.findings.map(({ level, code, refs, detail, resolution }) => [level, code, refs.join("; "), detail, resolution]),
  ]));
  await put("sources.csv", table([
    ["Source reference", "SHA-256", "Disposition", "Destination entity", "Destination ID"],
    ...plan.rows.map((row) => [row.ref, row.digest, row.disposition, row.entity?.type, row.entity?.id]),
  ]));
  return directory;
}
