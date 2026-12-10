"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateLabel, money } from "@/lib/format";
import { depositSchema } from "@/lib/validation";
import { PlayerPicker, type PlayerOption } from "./player-picker";
import { ReviewDialogs, ReviewRows, useReview } from "./review";

type FormFields = { date: string; amount: string; name: string };

export function DepositForm({ today, players }: { today: string; players: PlayerOption[] }) {
  const [mode, setMode] = useState<"existing" | "new">(players.length ? "existing" : "new");
  const [playerId, setPlayerId] = useState("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState({ date: today, amount: "0", player: "" });
  const { register, handleSubmit, reset } = useForm<FormFields>({ defaultValues: { date: today, amount: "", name: "" } });
  const flow = useReview({ endpoint: "/api/deposit", success: "Deposit berhasil dicatat.", reset: () => {
    reset();
    setPlayerId("");
    setMode("existing");
    setError("");
  } });

  function preview(fields: FormFields) {
    const player = mode === "new" ? { kind: "new", name: fields.name } : { kind: "existing", id: playerId };
    const validated = depositSchema.omit({ key: true }).safeParse({ date: fields.date, amount: fields.amount, player });
    if (!validated.success) {
      setError("Pilih atau isi nama pemain, tanggal, dan nominal rupiah yang valid.");
      return;
    }
    setError("");
    setSummary({ date: fields.date, amount: fields.amount, player: mode === "new" ? fields.name.trim() : players.find(({ id }) => id === playerId)?.name ?? "" });
    flow.review(validated.data);
  }

  return (
    <div className="max-w-[780px] space-y-3">
      <form onSubmit={handleSubmit(preview)} noValidate className="space-y-3">
        <Card className="gap-0 py-0 shadow-none">
          <CardContent className="space-y-5 p-4 sm:p-6">
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-primary">Pemain</legend>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {([{ value: "existing", text: "Pilih pemain" }, { value: "new", text: "Tambah pemain baru" }] as const).map(({ value, text }) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md px-2 text-center text-xs font-semibold has-checked:bg-primary has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-ring sm:text-sm">
                    <input className="sr-only" type="radio" name="deposit-mode" value={value} checked={mode === value} onChange={() => { setMode(value); setError(""); }} />
                    {text}
                  </label>
                ))}
              </div>
              <div className="mt-3">
                {mode === "existing" ? <>
                  <Label htmlFor="deposit-player" className="mb-2">Nama pemain</Label>
                  <PlayerPicker players={players} value={playerId} onSelect={setPlayerId} />
                </> : <>
                  <Label htmlFor="new-player" className="mb-2">Nama pemain baru</Label>
                  <Input id="new-player" className="h-11" maxLength={80} {...register("name")} placeholder="Nama yang ditampilkan" />
                </>}
              </div>
            </fieldset>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <div className="min-w-0"><Label htmlFor="deposit-date" className="mb-2">Tanggal top-up</Label><Input type="date" id="deposit-date" className="h-11" {...register("date")} /></div>
              <div><Label htmlFor="deposit-amount" className="mb-2">Nominal deposit (Rp)</Label><Input id="deposit-amount" inputMode="numeric" className="h-11" maxLength={9} placeholder="100000" {...register("amount")} /></div>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </CardContent>
        </Card>
        <div className="sticky-review"><Button type="submit" className="h-11 w-full bg-accent text-primary hover:bg-accent/80">Tinjau deposit <ArrowRight /></Button></div>
      </form>
      <ReviewDialogs flow={flow} title="Konfirmasi deposit">
        <ReviewRows items={[["Pemain", summary.player], ["Tanggal", dateLabel(summary.date)], ["Nominal", money(summary.amount)]]} />
      </ReviewDialogs>
    </div>
  );
}
