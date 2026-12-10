"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { money } from "@/lib/format";

export function CashChart({ months }: { months: { label: string; inflow: string; outflow: string }[] }) {
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#2d684f]" /> Pemasukan</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#a5cc60]" /> Pengeluaran</span>
      </div>
      <div className="mt-4 h-40 w-full min-w-0" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={months} margin={{ left: 0, right: 0, top: 4, bottom: 2 }} barGap={3}>
            <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="#dae4da" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#52665b", fontSize: 10 }} interval={0} />
            <Tooltip formatter={(value, name) => [money(String(value)), name]} cursor={{ fill: "#eef2ed" }} />
            <Bar dataKey="inflow" name="Pemasukan" fill="#2d684f" radius={[4, 4, 0, 0]} maxBarSize={23} isAnimationActive={false} />
            <Bar dataKey="outflow" name="Pengeluaran" fill="#a5cc60" radius={[4, 4, 0, 0]} maxBarSize={23} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded-sm py-2 font-semibold">Rincian per bulan</summary>
        <ul className="divide-y" aria-label="Rincian arus kas">
          {months.map((month) => <li key={month.label} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"><strong>{month.label}</strong><span>Masuk {money(month.inflow)} · Keluar {money(month.outflow)}</span></li>)}
        </ul>
      </details>
    </>
  );
}
