"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dateLabel, money } from "@/lib/format";
import { expenseSchema, categoryLabels, type ExpenseInput } from "@/lib/validation";
import { ReviewDialogs, ReviewRows, useReview } from "./review";

type Fields = Pick<ExpenseInput, "date" | "amount" | "description">;

export function ExpenseForm({ today }: { today: string }) {
  const [category, setCategory] = useState<ExpenseInput["category"]>("SHUTTLECOCK");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Omit<ExpenseInput, "key">>({ date: today, amount: "0", description: "", category: "SHUTTLECOCK" });
  const { register, handleSubmit, reset } = useForm<Fields>({ defaultValues: { date: today, amount: "", description: "" } });
  const flow = useReview({ endpoint: "/api/pengeluaran", success: "Pengeluaran berhasil dicatat.", reset: () => {
    reset();
    setCategory("SHUTTLECOCK");
    setError("");
  } });

  function preview(fields: Fields) {
    const validated = expenseSchema.omit({ key: true }).safeParse({ ...fields, category });
    if (!validated.success) {
      setError("Isi tanggal, keterangan, dan nominal rupiah yang valid.");
      return;
    }
    setError("");
    setSummary(validated.data);
    flow.review(validated.data);
  }

  return (
    <div className="max-w-[780px] space-y-3">
      <form onSubmit={handleSubmit(preview)} noValidate className="space-y-3">
        <Card className="gap-0 py-0 shadow-none">
          <CardContent className="space-y-5 p-4 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0"><Label htmlFor="expense-date" className="mb-2">Tanggal pengeluaran</Label><Input id="expense-date" className="h-11" type="date" {...register("date")} /></div>
              <div><Label htmlFor="expense-category" className="mb-2">Kategori</Label>
                <Select value={category} onValueChange={(value) => setCategory(value as ExpenseInput["category"])}>
                  <SelectTrigger id="expense-category" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(categoryLabels).map(([value, text]) => <SelectItem key={value} value={value} className="min-h-11">{text}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div><Label htmlFor="expense-description" className="mb-2">Keterangan</Label><Input id="expense-description" className="h-11" maxLength={200} placeholder="Contoh: Beli dua slop kok" {...register("description")} /></div>
            <div><Label htmlFor="expense-amount" className="mb-2">Nominal pengeluaran (Rp)</Label><Input id="expense-amount" inputMode="numeric" className="h-11" maxLength={9} placeholder="90000" {...register("amount")} /></div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </CardContent>
        </Card>
        <div className="sticky-review"><Button type="submit" className="h-11 w-full bg-accent text-primary hover:bg-accent/80">Tinjau pengeluaran <ArrowRight /></Button></div>
      </form>
      <ReviewDialogs flow={flow} title="Konfirmasi pengeluaran">
        <ReviewRows items={[["Tanggal", dateLabel(summary.date)], ["Kategori", categoryLabels[summary.category]], ["Keterangan", summary.description], ["Nominal", money(summary.amount)]]} />
      </ReviewDialogs>
    </div>
  );
}
