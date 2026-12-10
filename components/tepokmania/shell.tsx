"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, CircleAlert, CirclePlus, Ellipsis, Feather, Grid2X2, LockKeyhole, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const readLinks = [
  { title: "Beranda", mobile: "Home", href: "/", icon: Grid2X2 },
  { title: "Riwayat mabar", mobile: "Riwayat", href: "/riwayat", icon: CalendarDays },
  { title: "Saldo pemain", mobile: "Saldo", href: "/saldo", icon: Wallet },
  { title: "Tunggakan", mobile: "Tagihan", href: "/tunggakan", icon: CircleAlert },
];
export const writeLinks = [
  { title: "Catat patungan", mobile: "Mabar", href: "/patungan", icon: Feather },
  { title: "Top-up deposit", mobile: "Deposit", href: "/deposit", icon: CirclePlus },
  { title: "Pembelian kok", mobile: "Beli kok", href: "/pengeluaran", icon: ReceiptText },
];

function Brand({ mobile = false }: { mobile?: boolean }) {
  return (
    <Link href="/" prefetch={false} className={cn("flex min-h-11 items-center gap-3 rounded-lg", mobile && "text-primary")}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Feather size={22} strokeWidth={2.6} /></span>
      <span>
        <span className="block font-heading text-[1.05rem] leading-tight font-extrabold tracking-tight">TEPOKMANIA.</span>
        <span className={cn("block text-[0.61rem] font-semibold tracking-[0.21em]", mobile ? "text-muted-foreground" : "text-[#a8c6b9]")}>BADMINTON CLUB</span>
      </span>
    </Link>
  );
}

function LockButton({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function lock() {
    setBusy(true);
    try {
      const result = await fetch("/api/admin/lock", { method: "POST" });
      if (!result.ok) throw new Error();
      toast.success("Akses admin dikunci.");
      router.refresh();
    } catch {
      toast.error("Gagal mengunci akses. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="ghost" type="button" disabled={busy} className={cn("h-11 justify-start", className)} onClick={lock}><LockKeyhole /> Kunci akses</Button>;
}

function NavLink({ item, pathname, desktop = false }: {
  item: { title: string; href: string; icon: LucideIcon }; pathname: string; desktop?: boolean;
}) {
  const active = pathname === item.href;
  const Icon = item.icon;
  return (
    <Link href={item.href} prefetch={false} aria-current={active ? "page" : undefined}
      className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold",
        desktop ? active ? "bg-accent text-primary" : "text-[#c5d9d0] hover:bg-white/10 hover:text-white" :
          active ? "bg-secondary text-primary" : "text-foreground hover:bg-muted")}>
      <Icon size={18} aria-hidden /> {item.title}
    </Link>
  );
}

export function Shell({ children, unlocked }: { children: ReactNode; unlocked: boolean }) {
  const pathname = usePathname();
  const current = [...readLinks, ...writeLinks].find(({ href }) => href === pathname);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[235px_minmax(0,1fr)]">
      <a href="#konten" className="sr-only z-50 rounded-lg bg-card px-4 py-3 focus:not-sr-only focus:fixed focus:top-4 focus:left-4">Lewati ke konten</a>
      <aside className="sticky top-0 hidden h-dvh flex-col bg-[#102d24] px-4 pt-7 pb-5 text-white lg:flex">
        <div className="px-2"><Brand /></div>
        <nav aria-label="Navigasi utama" className="mt-12 space-y-8">
          <div>
            <p className="mb-2 px-3 text-[0.65rem] font-semibold tracking-[0.2em] text-[#a8c6b9] uppercase">Klub</p>
            <div className="space-y-1">{readLinks.map((item) => <NavLink key={item.href} item={item} pathname={pathname} desktop />)}</div>
          </div>
          <div>
            <p className="mb-2 px-3 text-[0.65rem] font-semibold tracking-[0.2em] text-[#a8c6b9] uppercase">Transaksi</p>
            <div className="space-y-1">{writeLinks.map((item) => <NavLink key={item.href} item={item} pathname={pathname} desktop />)}</div>
          </div>
        </nav>
        {unlocked && <LockButton className="mt-auto w-full text-[#c5d9d0] hover:bg-white/10 hover:text-white" />}
      </aside>
      <div className="min-w-0">
        <header className="border-b bg-card">
          <div className="content-wrap flex min-h-[68px] items-center justify-between">
            <div className="lg:hidden"><Brand mobile /></div>
            <div className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex">
              <span>Kas klub</span><span aria-hidden>/</span><span className="font-medium text-primary">{current?.title ?? "Tepokmania"}</span>
            </div>
            {unlocked && <div className="lg:hidden"><LockButton className="px-2 text-xs" /></div>}
          </div>
        </header>
        <main id="konten" className="content-wrap pt-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pt-8 lg:pb-10">{children}</main>
      </div>
      <nav aria-label="Navigasi seluler" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t bg-card px-2 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {readLinks.slice(0, 3).map(({ href, mobile, icon: Icon }) => (
          <Link href={href} key={href} prefetch={false} aria-current={href === pathname ? "page" : undefined}
            className="my-1 flex min-w-0 flex-col items-center gap-1 rounded-lg py-1.5 text-xs font-semibold text-primary">
            <span className={cn("flex h-8 w-12 items-center justify-center rounded-xl", href === pathname ? "bg-accent" : "bg-muted")}><Icon size={17} aria-hidden /></span>
            {mobile}
          </Link>
        ))}
        <Sheet>
          <SheetTrigger asChild>
            <button type="button" className="my-1 flex min-w-0 flex-col items-center gap-1 rounded-lg py-1.5 text-xs font-semibold text-primary">
              <span className={cn("flex h-8 w-12 items-center justify-center rounded-xl", !readLinks.slice(0, 3).some(({ href }) => pathname === href) ? "bg-accent" : "bg-muted")}><Ellipsis size={20} aria-hidden /></span>
              Menu
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-auto rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <SheetHeader><SheetTitle>Menu klub</SheetTitle><SheetDescription>Lihat tunggakan atau catat transaksi.</SheetDescription></SheetHeader>
            <div className="space-y-1 px-4">
              {[readLinks[3], ...writeLinks].map(({ href, icon: Icon, title }) => (
                <SheetClose asChild key={href}>
                  <Link href={href} prefetch={false} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold hover:bg-muted">
                    <Icon size={18} aria-hidden />{title}
                  </Link>
                </SheetClose>
              ))}
              {unlocked && <LockButton className="w-full px-3" />}
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
