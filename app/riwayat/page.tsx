import { CalendarDays } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, PageHeading } from "@/components/tepokmania/sections";
import { dateLabel, money, parseDate, todayJakarta } from "@/lib/format";
import { getSessions } from "@/lib/services/reads";

export const dynamic = "force-dynamic";
export const metadata = { title: "Riwayat mabar" };

export default async function Riwayat({ searchParams }: { searchParams: Promise<{ tanggal?: string | string[] }> }) {
  const raw = (await searchParams).tanggal;
  const selected = typeof raw === "string" && raw !== "" ? raw : todayJakarta();
  const date = parseDate(selected);
  const sessions = date ? await getSessions(date) : null;
  return (
    <>
      <PageHeading title="Riwayat mabar" description="Lihat peserta, tagihan, dan penerimaan kas per tanggal." />
      <form action="/riwayat" className="mb-5 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4">
        <div className="min-w-0 flex-1 sm:max-w-56">
          <Label htmlFor="history-date" className="mb-2">Tanggal mabar</Label>
          <Input id="history-date" type="date" name="tanggal" className="h-11" required defaultValue={date ? selected : ""} />
        </div>
        <Button className="h-11" type="submit">Tampilkan</Button>
        {!date && <p role="alert" className="w-full text-sm text-destructive">Pilih tanggal yang valid.</p>}
      </form>
      {sessions && (sessions.rows.length === 0 ? (
        <EmptyState title="Belum ada mabar" description={`Belum ada sesi yang tercatat pada ${dateLabel(selected)}.`} icon={CalendarDays} />
      ) : (
        <div className="space-y-3">
          <Card className="gap-0 py-0 shadow-none">
            <CardContent className="p-4">
              <h2 className="font-heading font-extrabold text-primary">{dateLabel(selected)}</h2>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs sm:gap-4 sm:text-sm">
                <div><dt className="text-muted-foreground">Pemain unik</dt><dd className="mt-1 font-bold">{sessions.participants}</dd></div>
                <div><dt className="text-muted-foreground">Total tagihan</dt><dd className="money mt-1 font-bold">{money(sessions.charges)}</dd></div>
                <div><dt className="text-muted-foreground">Kas diterima</dt><dd className="money mt-1 font-bold">{money(sessions.collected)}</dd></div>
              </dl>
            </CardContent>
          </Card>
          {sessions.rows.map((session, index) => (
            <Card key={session.id} className="gap-0 py-0 shadow-none">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-heading font-extrabold text-primary">Sesi mabar {sessions.rows.length - index}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{session.participants} pemain · {session.paymentMethod === "DEPOSIT" ? "Potong deposit" : "Cash / Transfer"}</p>
                  </div>
                  <div className="text-sm">
                    <p className="money font-bold">{money(session.charges)}</p>
                    <p className="money text-xs text-muted-foreground">Kas {money(session.collected)}</p>
                  </div>
                </div>
                <ul className="mt-3 divide-y border-t sm:hidden" aria-label="Kontribusi pemain">
                  {session.details.map((detail) => <li key={detail.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0 break-words">{detail.player.name}<span className="block text-xs text-muted-foreground">{detail.quantity === null ? "Kok tidak diketahui" : `${detail.quantity} kok`}</span></span>
                    <span className="money shrink-0 text-right font-semibold">{money(detail.amount)}</span>
                  </li>)}
                </ul>
                <div className="mt-3 hidden sm:block">
                  <Table>
                    <TableHeader><TableRow><TableHead>Pemain</TableHead><TableHead>Kok</TableHead><TableHead className="text-right">Tagihan</TableHead></TableRow></TableHeader>
                    <TableBody>{session.details.map((detail) => <TableRow key={detail.id}>
                      <TableCell className="max-w-60 whitespace-normal break-words">{detail.player.name}</TableCell><TableCell>{detail.quantity ?? "Tidak diketahui"}</TableCell>
                      <TableCell className="money text-right font-semibold">{money(detail.amount)}</TableCell>
                    </TableRow>)}</TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ))}
    </>
  );
}
