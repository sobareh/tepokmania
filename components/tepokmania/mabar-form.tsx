"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Feather, Minus, Plus, Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateLabel, money, normalizeName } from "@/lib/format";
import { mabarSchema, MAX_PLAYERS, MAX_QUANTITY, type MabarInput } from "@/lib/validation";
import type { PlayerOption } from "./player-picker";
import { ReviewDialogs, ReviewRows, useReview } from "./review";
import { EmptyState } from "./sections";

export function MabarForm({ today, players, initialTariff }: { today: string; players: PlayerOption[]; initialTariff: number }) {
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<MabarInput["method"]>("DEPOSIT");
  const [tariff, setTariff] = useState(initialTariff);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const matches = players.filter(({ name }) => normalizeName(name).includes(normalizeName(query)));
  const chosen = players.filter(({ id }) => selected[id] > 0);
  const quantity = chosen.reduce((sum, { id }) => sum + selected[id], 0);
  const total = quantity * tariff;

  const flow = useReview({ endpoint: "/api/patungan", success: "Sesi mabar berhasil dicatat.",
    reset: () => { setSelected({}); setQuery(""); setError(""); },
    onTariffChange: setTariff,
  });

  function change(id: string, next: number) {
    if (next < 0 || next > MAX_QUANTITY) return;
    if (!selected[id] && next > 0 && chosen.length >= MAX_PLAYERS) {
      setError(`Maksimal ${MAX_PLAYERS} pemain per sesi.`);
      return;
    }
    setSelected((current) => ({ ...current, [id]: next }));
    setError("");
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = { date, method, displayedTariff: tariff, players: chosen.map(({ id }) => ({ id, quantity: selected[id] })) };
    const verified = mabarSchema.omit({ key: true }).safeParse(payload);
    if (!verified.success) {
      setError("Pilih tanggal yang valid dan isi jumlah kok untuk setiap pemain.");
      return;
    }
    setError("");
    flow.review(verified.data);
  }

  return (
    <div className="max-w-[860px] space-y-3">
      <form onSubmit={preview} noValidate className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary px-4 py-3 text-sm text-primary">
          <p className="flex items-center gap-2 font-semibold"><Feather size={17} /> Tarif shuttlecock</p>
          <p className="money font-bold">{money(tariff)} / kok</p>
        </div>
        <Card className="gap-0 py-0 shadow-none">
          <CardContent className="grid gap-4 p-4 sm:p-5">
            <div className="max-w-56"><Label htmlFor="mabar-date" className="mb-2">Tanggal mabar</Label>
              <Input id="mabar-date" type="date" className="h-11" value={date} onChange={(event) => setDate(event.target.value)} /></div>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Metode pembayaran</legend>
              <div className="grid max-w-[28rem] grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {([{ value: "DEPOSIT", text: "Potong deposit" }, { value: "CASH", text: "Cash / Transfer" }] as const).map(({ value, text }) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md px-2 text-center text-sm font-semibold has-checked:bg-primary has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-ring">
                    <input type="radio" name="mabar-method" className="sr-only" value={value} checked={method === value} onChange={() => setMethod(value)} />
                    {text}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{method === "CASH" ? "Pilih Cash / Transfer jika pembayaran semua pemain sudah diterima." : "Tagihan dipotong dari saldo masing-masing pemain. Saldo dapat menjadi tunggakan."}</p>
            </fieldset>
          </CardContent>
        </Card>

        <Card className="gap-0 py-0 shadow-none">
          <CardContent className="space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading font-extrabold text-primary">Pilih pemain</h2>
              <span className="text-xs font-semibold text-muted-foreground">{chosen.length} dipilih</span>
            </div>
            {players.length ? <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-3.5 left-3 text-muted-foreground" size={17} />
                <Input type="search" aria-label="Cari nama pemain" placeholder="Cari nama pemain" className="h-11 pl-9" value={query} maxLength={80} onChange={(event) => setQuery(event.target.value)} />
              </div>
              {matches.length === 0 && <p className="py-4 text-sm text-muted-foreground">Pemain tidak ditemukan.</p>}
              <ul className="space-y-2">
                {matches.map(({ id, name }) => {
                  const count = selected[id] || 0;
                  return (
                    <li key={id} className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 sm:px-3 ${count ? "border-[#9bb9a8] bg-[#f8fbf7]" : ""}`}>
                      <label htmlFor={`player-${id}`} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 sm:gap-3">
                        <Checkbox id={`player-${id}`} checked={count > 0} onCheckedChange={(checked) => change(id, checked === true ? 1 : 0)} className="size-5 shrink-0" />
                        <span className="min-w-0 text-sm">
                          <span className="block break-words font-semibold">{name}</span>
                          <span className="money block text-xs text-muted-foreground">{money(count * tariff)}</span>
                        </span>
                      </label>
                      <div className="flex shrink-0 items-center rounded-lg border bg-card">
                        <Button type="button" variant="ghost" className="size-11 rounded-r-none p-0" disabled={count <= 1} aria-label={`Kurangi kok ${name}`} onClick={() => change(id, count - 1)}><Minus size={16} /></Button>
                        <span className="min-w-5 text-center text-sm font-semibold tabular-nums">{count}</span>
                        <Button type="button" variant="ghost" className="size-11 rounded-l-none p-0" disabled={count >= MAX_QUANTITY} aria-label={`Tambah kok ${name}`} onClick={() => change(id, count + 1)}><Plus size={16} /></Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </> : <EmptyState title="Belum ada pemain aktif" description="Catat deposit pertama untuk menambahkan pemain." action={<Button type="button" variant="outline" asChild className="mt-2 h-11"><Link href="/deposit" prefetch={false}>Buka deposit</Link></Button>} />}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </CardContent>
        </Card>

        <div className="sticky-review">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2" aria-live="polite">
            <p className="text-sm text-muted-foreground">{chosen.length} pemain · {quantity} kok</p>
            <p className="money font-heading text-xl font-extrabold text-primary">{money(total)}</p>
          </div>
          <Button type="submit" disabled={!chosen.length} className="h-11 w-full bg-accent text-primary hover:bg-accent/80">Tinjau sesi mabar <ArrowRight /></Button>
        </div>
      </form>
      <ReviewDialogs flow={flow} title="Konfirmasi sesi mabar">
        <ReviewRows items={[
          ["Tanggal", dateLabel(date)], ["Metode", method === "DEPOSIT" ? "Potong deposit" : "Cash / Transfer · Sudah diterima"],
          ["Tarif per kok", money(tariff)], ["Peserta", `${chosen.length} pemain · ${quantity} kok`], ["Total tagihan", money(total)],
        ]} />
        <ul className="mt-3 max-h-40 divide-y overflow-y-auto px-1 text-sm" aria-label="Tagihan setiap pemain">
          {chosen.map(({ id, name }) => <li className="flex justify-between gap-2 py-2" key={id}>
            <span className="min-w-0 break-words">{name} <span className="text-xs text-muted-foreground">({selected[id]} kok)</span></span>
            <span className="money shrink-0 font-semibold">{money(selected[id] * tariff)}</span>
          </li>)}
        </ul>
      </ReviewDialogs>
    </div>
  );
}
