import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { unzipSync, zipSync } from "fflate";

export const headers = {
  Deposit_Pemain: ["Nama Pemain", "Total Top-Up", "Terpakai (Mabar)", "Sisa Saldo"],
  Log_Deposit: ["Tanggal", "Nama Pemain", "Jumlah Top-Up"],
  Data_Mabar: ["ID Mabar", "Nama Pemain", "Tanggal", "Nominal Patungan", "Metode Pembayaran"],
  Log_Kas_Keluar: ["Tanggal", "Keterangan", "Jumlah Pengeluaran"],
} as const;

export type Sheet = keyof typeof headers;
export type Cell = string | number | Date | boolean | null;
export type SourceCell = { value: Cell; formula?: true; unsupported?: true };
export type SourceRow = { sheet: Sheet; row: number; cells: SourceCell[] };
export type ImportSource = { digest: string; hashes: Record<string, string>; rows: SourceRow[]; extraSheets: number };
export type Input = { xlsx: string } | { csvDir: string };

const maxBytes = 16 * 1024 * 1024;
const maxRows = 25_000;

export const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

export function canonical(value: unknown): string {
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export async function readBounded(path: string) {
  const file = await open(path, "r");
  try {
    const { size, mtimeMs, ctimeMs } = await file.stat();
    if (!size || size > maxBytes) throw new Error("File must be between 1 byte and 16 MiB.");
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await file.read(buffer, 0, size, 0);
    const after = await file.stat();
    if (bytesRead !== size || after.size !== size || after.mtimeMs !== mtimeMs || after.ctimeMs !== ctimeMs) {
      throw new Error("Source changed while reading it. Export a fresh copy.");
    }
    return buffer;
  } finally {
    await file.close();
  }
}

function headerToken(value: Cell) {
  return typeof value === "string" ? value.trim().normalize("NFC").toLowerCase() : "";
}

function checkHeader(sheet: Sheet, values: Cell[]) {
  const expected = headers[sheet];
  if (expected.some((name, index) => headerToken(values[index]) !== headerToken(name))
      || values.slice(expected.length).some((value) => value !== null && value !== "")) {
    throw new Error(`Invalid header in ${sheet}. Expected ${expected.join(", ")}.`);
  }
}

function convert(value: ExcelJS.CellValue): SourceCell {
  if (value == null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return { value: value ?? null };
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? { value } : { value: null, unsupported: true };
  if ("formula" in value || "sharedFormula" in value) {
    return { ...convert(value.result ?? null), formula: true };
  }
  if ("richText" in value) return { value: value.richText.map((part) => part.text).join("") };
  return { value: null, unsupported: true };
}

function sanitizeArchive(input: Buffer) {
  let unpackedBytes = 0;
  let entries = 0;
  const entriesByName = unzipSync(input, { filter: ({ name, originalSize }) => {
    entries++;
    unpackedBytes += originalSize;
    if (entries > 512 || unpackedBytes > 64 * 1024 * 1024 || name.split(/[\\/]/).some((part) => part === "..")) {
      throw new Error("XLSX archive exceeds safe processing limits.");
    }
    return !/^xl\/(externalLinks\/|vbaProject)/i.test(name);
  } });
  return Buffer.from(zipSync(entriesByName, { level: 0 }));
}

async function readXlsx(path: string): Promise<ImportSource> {
  const source = await readBounded(path);
  const workbook = new ExcelJS.Workbook();
  const archive = sanitizeArchive(source);
  await workbook.xlsx.load(archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) as ArrayBuffer);
  const rows: SourceRow[] = [];
  for (const sheet of Object.keys(headers) as Sheet[]) {
    const tab = workbook.getWorksheet(sheet);
    if (!tab) throw new Error(`Missing sheet ${sheet}.`);
    if (tab.rowCount > maxRows + 1 || tab.columnCount > 128) throw new Error(`Sheet exceeds the supported dimensions: ${sheet}.`);
    const width = headers[sheet].length;
    const first = tab.getRow(1);
    checkHeader(sheet, Array.from({ length: first.cellCount }, (_, index) => convert(first.getCell(index + 1).value).value));
    tab.eachRow((row, number) => {
      if (number === 1) return;
      const cells = Array.from({ length: width }, (_, index) => convert(row.getCell(index + 1).value));
      if (cells.some(({ value, formula, unsupported }) => (value !== null && value !== "") || formula || unsupported)) {
        const extra = Array.from({ length: Math.max(0, row.cellCount - width) }, (_, index) => convert(row.getCell(width + index + 1).value));
        if (extra.some(({ value, formula, unsupported }) => (value !== null && value !== "") || formula || unsupported)) {
          throw new Error(`Unexpected extra data in ${sheet} row ${number}.`);
        }
        rows.push({ sheet, row: number, cells });
      }
    });
  }
  const digest = sha(source);
  return { digest, hashes: { xlsx: digest }, rows, extraSheets: workbook.worksheets.length - Object.keys(headers).length };
}

async function readCsv(directory: string): Promise<ImportSource> {
  const hashes: Record<string, string> = {};
  const rows: SourceRow[] = [];
  for (const sheet of Object.keys(headers) as Sheet[]) {
    const bytes = await readBounded(join(directory, `${sheet}.csv`));
    hashes[sheet] = sha(bytes);
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    let records: { record: string[]; info: { lines: number } }[];
    try {
      records = parse(decoded, { bom: true, info: true, relax_column_count: true, max_record_size: 8192 }) as unknown as typeof records;
    } catch {
      throw new Error(`Invalid CSV in ${sheet}.`);
    }
    if (!records.length || records.length > maxRows + 1) throw new Error(`Unexpected row count in ${sheet}.`);
    checkHeader(sheet, records[0].record);
    const width = headers[sheet].length;
    for (const { record, info } of records.slice(1)) {
      if (!record.some((value) => value.trim())) continue;
      if (record.slice(width).some((value) => value.trim())) throw new Error(`Unexpected extra data in ${sheet} row ${info.lines}.`);
      const cells = Array.from({ length: width }, (_, index) => ({ value: record[index] ?? null }));
      rows.push({ sheet, row: info.lines, cells });
    }
  }
  return { digest: sha(canonical(hashes)), hashes, rows, extraSheets: 0 };
}

export function readSource(input: Input) {
  return "xlsx" in input ? readXlsx(input.xlsx) : readCsv(input.csvDir);
}

export function rowRef({ sheet, row }: SourceRow) {
  return `${sheet}:${row}`;
}

export function rowDigest(row: SourceRow) {
  return sha(canonical(row.cells));
}
