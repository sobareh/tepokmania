import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CircleAlert, Feather, Plus, ReceiptText, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CashChart } from "@/components/tepokmania/cash-chart";
import { PageHeading } from "@/components/tepokmania/sections";
import { money } from "@/lib/format";
import { getDashboard } from "@/lib/services/reads";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const actions = [
  { href: "/patungan", title: "Catat sesi mabar", short: "Mabar", icon: Feather },
  { href: "/deposit", title: "Top-up pemain", short: "Deposit", icon: Plus },
  { href: "/pengeluaran", title: "Catat pembelian kok", short: "Beli kok", icon: ReceiptText },
  { href: "/tunggakan", title: "Lihat tunggakan", short: "Tagihan", icon: CircleAlert },
];

export default async function Home() {
  const values = await getDashboard();
  const metrics = [
    { label: "Total pemasukan", amount: values.inflow, caption: "Deposit dan pembayaran mabar", icon: ArrowDownLeft },
    { label: "Total pengeluaran", amount: values.outflow, caption: "Kok dan biaya operasional", icon: ArrowUpRight },
    { label: "Total tunggakan", amount: values.arrearsTotal, caption: `${values.arrearsCount} pemain memiliki tunggakan`, icon: CircleAlert, arrears: true },
  ];

  return (
    <>
      <PageHeading title="Kas Tepokmania" description="Pantau kas, saldo pemain, dan aktivitas mabar klub."
        action={<Button asChild className="hidden h-11 sm:inline-flex"><Link href="/patungan" prefetch={false}><Plus /> Catat mabar</Link></Button>} />
      <section aria-label="Ringkasan kas sepanjang waktu" className="relative isolate overflow-hidden rounded-xl bg-primary text-white shadow-sm">
        <div aria-hidden="true" className="court opacity-55 sm:opacity-100"><div className="court-ball" /></div>
        <div className="relative px-5 py-6 sm:px-8 sm:py-7">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[#ccded3] uppercase"><Wallet size={15} /> Saldo kas klub</p>
          <p className="money my-1.5 font-heading text-[clamp(1.85rem,6vw,3.1rem)] leading-tight font-extrabold">{money(values.balance)}</p>
          <p className="text-xs text-[#ccded3]">Sepanjang waktu</p>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-3 sm:hidden">
            <div><p className="text-xs text-[#ccded3]">Pemasukan</p><p className="money font-bold text-accent">{money(values.inflow)}</p></div>
            <div><p className="text-xs text-[#ccded3]">Pengeluaran</p><p className="money font-bold">{money(values.outflow)}</p></div>
          </div>
        </div>
      </section>

      <section aria-label="Akses cepat seluler" className="mt-5 sm:hidden">
        <h2 className="mb-2 text-base font-extrabold text-primary">Akses cepat</h2>
        <div className="grid grid-cols-4 gap-2">
          {actions.map(({ href, short, icon: Icon }) => (
            <Link key={href} href={href} prefetch={false} className="flex min-w-0 flex-col items-center gap-2 rounded-xl border bg-card px-1 py-3 text-center text-[0.68rem] leading-tight font-semibold text-primary hover:bg-muted">
              <span className="rounded-lg bg-secondary p-2"><Icon size={17} aria-hidden /></span>{short}
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Rincian sepanjang waktu" className="mt-4 grid gap-3 sm:grid-cols-3">
        {metrics.map(({ label, amount, caption, icon: Icon, arrears }) => (
          <Card key={label} className={cn("gap-0 py-0 shadow-none", !arrears && "hidden sm:flex")}>
            <CardContent className="p-4">
              <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Icon size={16} aria-hidden /> {label}</p>
              <p className={cn("money mt-2 font-heading text-xl font-extrabold sm:text-[1.28rem]", arrears && amount > 0n ? "text-destructive" : "text-primary")}>{money(amount)}</p>
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <p className="mt-1 text-xs text-muted-foreground">{caption}</p>
                {arrears && <Link href="/tunggakan" prefetch={false} className="flex min-h-11 items-center gap-1 rounded-sm text-xs font-semibold text-primary sm:hidden">Lihat semua <ArrowRight size={13} /></Link>}
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card className="min-w-0 gap-0 py-0 shadow-none">
          <CardContent className="p-4 sm:p-5">
            <h2 className="font-heading text-base font-extrabold text-primary">Arus kas bulanan</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Enam bulan terakhir · {values.months.at(0)?.label} – {values.months.at(-1)?.label}</p>
            <CashChart months={values.months} />
          </CardContent>
        </Card>
        <Card className="hidden gap-0 py-0 shadow-none sm:flex">
          <CardContent className="p-5">
            <h2 className="font-heading text-base font-extrabold text-primary">Akses cepat</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {actions.map(({ href, title, icon: Icon }) => (
                <Link href={href} key={href} prefetch={false} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs font-semibold text-primary hover:bg-secondary">
                  <Icon size={16} aria-hidden className="shrink-0" />{title}<ArrowRight size={15} className="ml-auto shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
