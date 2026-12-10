import Link from "next/link";
import { CircleCheck, Wallet } from "lucide-react";
import { ArrearsDownload } from "@/components/tepokmania/arrears-download";
import { EmptyState, PageHeading } from "@/components/tepokmania/sections";
import { Card, CardContent } from "@/components/ui/card";
import { money, todayJakarta } from "@/lib/format";
import { getArrears } from "@/lib/services/reads";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tunggakan" };

export default async function Tunggakan() {
  const { total, players } = await getArrears();
  return (
    <>
      <PageHeading title="Tunggakan pemain" description="Lihat saldo deposit di bawah nol dan unduh rekap untuk dibagikan."
        action={<ArrearsDownload entries={players} date={todayJakarta()} total={total.toString()} />} />
      <Card className="mb-4 gap-0 py-0 shadow-none">
        <CardContent className="p-5">
          <p className="text-sm text-muted-foreground">Total tunggakan</p>
          <p className="money mt-1 font-heading text-3xl font-extrabold text-primary">{money(total)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{players.length} pemain memiliki tunggakan</p>
        </CardContent>
      </Card>
      {players.length === 0 ? <EmptyState title="Tidak ada tunggakan" description="Saldo deposit semua pemain nol atau positif." icon={CircleCheck} /> : (
        <Card className="gap-0 py-0 shadow-none">
          <CardContent className="p-4">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-primary"><Wallet size={16} /> Daftar pemain</h2>
            <ul className="divide-y">
              {players.map((player) => <li key={player.id}>
                <Link href={`/saldo?pemain=${player.id}#riwayat-pemain`} prefetch={false}
                  className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md py-2 text-sm hover:bg-muted">
                  <span className="break-words font-semibold">{player.name}</span>
                  <span className="money text-right font-bold text-destructive">{money(player.amount)}</span>
                </Link>
              </li>)}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
