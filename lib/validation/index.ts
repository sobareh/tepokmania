import { z } from "zod";
import { normalizeName, parseDate } from "@/lib/format";

export const MAX_AMOUNT = 100_000_000;
export const MAX_QUANTITY = 99;
export const MAX_PLAYERS = 100;
export const MAX_TARIFF = 1_000_000;
export const TARIFF_KEY = "price_per_shuttle";
export const pinSchema = z.string().length(4).regex(/^[0-9]{4}$/, "PIN harus terdiri dari empat angka.");
export const businessDate = z.string().refine((value) => !!parseDate(value), "Tanggal tidak valid.");
const id = z.uuid();
const requestKey = z.uuid().transform((value) => value.toLowerCase());
const amount = z.string().regex(/^[1-9][0-9]{0,8}$/, "Masukkan nominal rupiah bulat.").refine((value) => Number(value) <= MAX_AMOUNT, "Nominal maksimal Rp 100.000.000.");
const name = z.string().trim().transform((value) => value.normalize("NFC")).pipe(
  z.string().min(1, "Nama wajib diisi.").max(80, "Nama maksimal 80 karakter.")
    .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value), "Nama mengandung karakter yang tidak diizinkan.")
    .refine((value) => normalizeName(value).length <= 120, "Nama terlalu panjang setelah dinormalisasi."),
);
export const depositSchema = z.strictObject({
  date: businessDate, amount, key: requestKey,
  player: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("existing"), id }),
    z.strictObject({ kind: z.literal("new"), name }),
  ]),
});
export const mabarSchema = z.strictObject({
  date: businessDate, key: requestKey, method: z.enum(["DEPOSIT", "CASH"]),
  displayedTariff: z.number().int().min(1).max(MAX_TARIFF),
  players: z.array(z.strictObject({ id, quantity: z.number().int().min(1).max(MAX_QUANTITY) })).min(1).max(MAX_PLAYERS)
    .refine((players) => new Set(players.map(({ id }) => id.toLowerCase())).size === players.length, "Pemain tidak boleh dipilih lebih dari sekali."),
});
export const expenseSchema = z.strictObject({
  date: businessDate, amount, key: requestKey,
  category: z.enum(["SHUTTLECOCK", "OPERASIONAL", "OTHER"]),
  description: z.string().trim().min(1, "Keterangan wajib diisi.").max(200, "Keterangan maksimal 200 karakter."),
});
export const categoryLabels = { SHUTTLECOCK: "Kok", OPERASIONAL: "Operasional", OTHER: "Lainnya" } as const;

export type DepositInput = z.infer<typeof depositSchema>;
export type MabarInput = z.infer<typeof mabarSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
