import Link from "next/link";
import { CircleAlert, Search, Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageHeading } from "@/components/tepokmania/sections";
import { dateLabel, money } from "@/lib/format";
import { getPlayerBalances, type PlayerHistoryKind } from "@/lib/services/reads";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saldo pemain" };

export default async function Saldo({ searchParams }: { searchParams: Promise<{ q?: string; pemain?: string; halaman?: string }> }) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const id = typeof params.pemain === "string" && /^[a-f0-9-]{36}$/.test(params.pemain) ? params.pemain : "";
  const page = typeof params.halaman === "string" && /^[1-9][0-9]{0,5}$/.test(params.halaman) ? Number(params.halaman) : 1;
  const result = await getPlayerBalances(query, id, page);

  function link(player: string, historyPage = 1) {
    const search = new URLSearchParams({ pemain: player });
    if (query) search.set("q", query);
    if (historyPage > 1) search.set("halaman", String(historyPage));
    return `/saldo?${search}#riwayat-pemain`;
  }

  return (
    <>
      <PageHeading title="Saldo pemain" description="Cari pemain untuk melihat saldo deposit dan riwayat transaksinya."
        action={<Button variant="outline" asChild className="h-11"><Link href="/tunggakan" prefetch={false}><CircleAlert /> Tunggakan</Link></Button>} />
      <form action="/saldo" className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4">
        <div className="min-w-0 flex-1 sm:max-w-80">
          <Label htmlFor="player-search" className="mb-2">Nama pemain</Label>
          <Input id="player-search" type="search" name="q" className="h-11" maxLength={80} defaultValue={query} placeholder="Cari nama pemain" />
        </div>
        <Button type="submit" className="h-11"><Search /> Cari</Button>
      </form>
      {result.matches.length === 0 ? (
        <EmptyState title={query ? "Pemain tidak ditemukan" : "Belum ada pemain"} description={query ? "Gunakan kata pencarian lain." : "Pemain baru akan muncul setelah top-up pertama."} icon={Wallet} />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]">
          <Card className="gap-0 py-0 shadow-none">
            <CardContent className="p-3">
              <h2 className="px-2 py-2 font-heading text-sm font-bold text-primary">Daftar pemain</h2>
              <ul className="max-h-[26rem] space-y-1 overflow-y-auto">
                {result.matches.map((player) => (
                  <li key={player.id}>
                    <Link href={link(player.id)} prefetch={false} aria-current={result.player?.id === player.id ? "true" : undefined}
                      className={cn("flex min-h-12 items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted", result.player?.id === player.id && "bg-secondary")}>
                      <span className="min-w-0 break-words font-semibold">{player.name}{!player.isActive && <span className="block text-xs font-normal text-muted-foreground">Tidak aktif</span>}</span>
                      <span className={cn("money shrink-0 text-right text-xs font-bold", player.balance < 0n ? "text-destructive" : "text-primary")}>{money(player.balance)}{player.balance < 0n && <span className="block font-medium">Tunggakan</span>}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <div id="riwayat-pemain" className="min-w-0 scroll-mt-4">
            {result.player ? (
              <Card className="gap-0 py-0 shadow-none">
                <CardContent className="min-w-0 p-4">
                  <h2 className="break-words font-heading text-lg font-extrabold text-primary">{result.player.name}</h2>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div><dt className="text-muted-foreground">Total top-up</dt><dd className="money mt-1 font-bold">{money(result.player.topUp)}</dd></div>
                    <div><dt className="text-muted-foreground">Deposit terpakai</dt><dd className="money mt-1 font-bold">{money(result.player.used)}</dd></div>
                    <div><dt className="text-muted-foreground">Saldo deposit</dt><dd className={cn("money mt-1 font-bold", result.player.balance < 0n && "text-destructive")}>{money(result.player.balance)}</dd></div>
                  </dl>
                  {result.player.balance < 0n && <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-destructive"><CircleAlert size={14} /> Memiliki tunggakan</p>}
                  <h3 className="mt-5 border-t pt-4 text-sm font-extrabold text-primary">Riwayat transaksi</h3>
                  {result.history.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Belum ada transaksi pada halaman ini.</p> : (
                    <>
                      <ul className="mt-2 divide-y sm:hidden">
                        {result.history.map((row) => <li key={row.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                          <span>{row.label}<span className="block text-xs text-muted-foreground">{dateLabel(row.date)} · {historyMethod(row.kind)}</span></span>
                          <span className="money shrink-0 text-right font-semibold">{money(row.amount)}</span>
                        </li>)}
                      </ul>
                      <div className="mt-2 hidden sm:block">
                        <Table>
                          <TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Transaksi</TableHead><TableHead className="text-right">Nominal</TableHead></TableRow></TableHeader>
                          <TableBody>{result.history.map((row) => <TableRow key={row.id}>
                            <TableCell>{dateLabel(row.date)}</TableCell>
                            <TableCell>{row.label}<span className="block text-xs text-muted-foreground">{historyMethod(row.kind)}</span></TableCell>
                            <TableCell className="money text-right font-semibold">{money(row.amount)}</TableCell>
                          </TableRow>)}</TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                  {(page > 1 || result.more) && <nav aria-label="Halaman riwayat pemain" className="mt-3 flex flex-wrap justify-between gap-2">
                    {page > 1 && <Button className="h-11" variant="outline" asChild><Link href={link(id, page - 1)} prefetch={false}>Sebelumnya</Link></Button>}
                    {result.more && <Button className="ml-auto h-11" variant="outline" asChild><Link href={link(id, page + 1)} prefetch={false}>Berikutnya</Link></Button>}
                  </nav>}
                </CardContent>
              </Card>
            ) : <EmptyState title="Pilih pemain" description="Pilih nama pada daftar untuk membuka saldo dan riwayat transaksinya." icon={Wallet} />}
          </div>
        </div>
      )}
    </>
  );
}

function historyMethod(kind: PlayerHistoryKind) {
  if (kind === "CASH") return "Cash / Transfer";
  if (kind === "DEPOSIT") return "Potong deposit";
  if (kind === "ADJUSTMENT") return "Koreksi saldo";
  return "Deposit masuk";
}
