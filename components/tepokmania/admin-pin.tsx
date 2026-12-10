"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pinSchema } from "@/lib/validation";
import { useOnline } from "./connectivity";

export function PinDialog({ open, onSuccess, onClose }: { open: boolean; onSuccess: () => void; onClose: () => void }) {
  const online = useOnline();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pin = input.current?.value ?? "";
    if (inFlight.current || !navigator.onLine) return;
    if (!pinSchema.safeParse(pin).success) {
      setMessage("PIN harus terdiri dari empat angka.");
      return;
    }
    inFlight.current = true;
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/pin", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }),
      });
      if (input.current) input.current.value = "";
      if (response.ok) onSuccess();
      else {
        const error = await response.json() as { message?: string; retryAfter?: number };
        setMessage(error.retryAfter ? `${error.message} Tunggu sekitar ${Math.ceil(error.retryAfter / 60)} menit.` : error.message ?? "PIN belum dapat diverifikasi.");
        input.current?.focus();
      }
    } catch {
      if (input.current) input.current.value = "";
      setMessage("Koneksi terganggu. Coba lagi.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !inFlight.current) onClose(); }}>
      <DialogContent className="max-w-[calc(100%-1.5rem)] sm:max-w-sm">
        <DialogHeader>
          <span className="mb-1 flex size-11 items-center justify-center self-start rounded-xl bg-secondary text-primary"><LockKeyhole size={21} /></span>
          <DialogTitle>Masukkan PIN admin</DialogTitle>
          <DialogDescription>PIN empat angka membuka akses transaksi selama 30 menit.</DialogDescription>
        </DialogHeader>
        <form onSubmit={unlock} className="space-y-3" noValidate>
          <div>
            <Label htmlFor="admin-pin" className="mb-2">PIN admin</Label>
            <Input ref={input} id="admin-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4}
              aria-invalid={Boolean(message)} aria-describedby={message ? "pin-message" : undefined}
              className="h-12 text-lg tracking-[0.4em]" required readOnly={loading} />
            {message && <p id="pin-message" role="alert" className="mt-2 text-sm text-destructive">{message}</p>}
          </div>
          <Button type="submit" disabled={loading || !online} className="h-11 w-full">{!online ? "Sedang offline" : loading ? "Memeriksa…" : "Buka akses"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LockedPage() {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <div className="flex flex-wrap gap-2 rounded-xl border bg-card p-4">
      <Button className="h-11" onClick={() => setOpen(true)}><LockKeyhole /> Buka akses admin</Button>
      <Button asChild variant="outline" className="h-11"><Link href="/" prefetch={false}>Kembali ke beranda</Link></Button>
      <PinDialog open={open} onClose={() => setOpen(false)} onSuccess={() => { setOpen(false); router.refresh(); }} />
    </div>
  );
}
