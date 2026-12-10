const rupiah = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const indonesiaDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const jakartaDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Jakarta" });

export function money(value: string | bigint | number) {
  const amount = BigInt(value);
  return amount < 0n ? `−Rp ${rupiah.format(-amount)}` : `Rp ${rupiah.format(amount)}`;
}

export function todayJakarta(now = new Date()) {
  return jakartaDate.format(now);
}

export function parseDate(value: string) {
  if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function dateKey(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function dateLabel(value: string) {
  const date = parseDate(value);
  return date ? indonesiaDate.format(date) : value;
}

export function normalizeName(value: string) {
  return value.trim().normalize("NFC").toLowerCase();
}
