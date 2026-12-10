"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PinDialog } from "./admin-pin";
import { useOnline } from "./connectivity";

type Reply = { message?: string; code?: string; tariff?: number };
type WorkflowOptions = {
  endpoint: string;
  success: string;
  reset: () => void;
  onTariffChange?: (tariff: number) => void;
};

export function useReview({ endpoint, success, reset, onTariffChange }: WorkflowOptions) {
  const router = useRouter();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const submitting = useRef(false);
  const request = useRef<Record<string, unknown> | null>(null);

  function review(payload: Record<string, unknown>) {
    if (submitting.current || uncertain) return;
    request.current = { ...payload, key: crypto.randomUUID() };
    setMessage("");
    setSaved(false);
    setOpen(true);
  }

  function close() {
    if (submitting.current || uncertain) return;
    setOpen(false);
    setMessage("");
    request.current = null;
  }

  function markUncertain() {
    setUncertain(true);
    setMessage("Status penyimpanan belum diketahui. Coba kirim kembali untuk memeriksa transaksi yang sama.");
  }

  async function save() {
    if (submitting.current || !request.current || !navigator.onLine) return;
    submitting.current = true;
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request.current) });
      if (response.ok) {
        setOpen(false);
        setUncertain(false);
        setSaved(true);
        request.current = null;
        reset();
        toast.success(success);
        router.refresh();
        return;
      }
      if (response.status >= 500) {
        markUncertain();
        return;
      }
      if (response.status === 401) {
        setOpen(false);
        setPinOpen(true);
        return;
      }
      const error = await response.json() as Reply;
      setUncertain(false);
      if (error.code === "TARIFF_CHANGED" && error.tariff && onTariffChange) {
        onTariffChange(error.tariff);
        request.current = { ...request.current, displayedTariff: error.tariff, key: crypto.randomUUID() };
      }
      setMessage(error.message ?? "Periksa kembali data transaksi.");
    } catch {
      markUncertain();
    } finally {
      submitting.current = false;
      setWorking(false);
    }
  }

  function resume() {
    setPinOpen(false);
    setOpen(true);
  }

  return { review, close, save, resume, open, pinOpen, working, uncertain, message, saved, success, online };
}

export function ReviewDialogs({ flow, title, children }: { flow: ReturnType<typeof useReview>; title: string; children: ReactNode }) {
  return (
    <>
      {flow.saved && <p role="status" className="flex items-center gap-2 rounded-lg bg-secondary p-3 text-sm font-semibold text-primary"><CircleCheck size={17} />{flow.success}</p>}
      <AlertDialog open={flow.open} onOpenChange={(open) => { if (!open) flow.close(); }}>
        <AlertDialogContent className="max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] overflow-y-auto sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>Periksa rincian berikut sebelum menyimpan.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="min-w-0">{children}</div>
          {flow.message && <p role="alert" className="flex gap-2 rounded-lg bg-muted p-3 text-sm text-destructive"><AlertCircle className="shrink-0" size={17} />{flow.message}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={flow.working || flow.uncertain}>Kembali</AlertDialogCancel>
            <Button type="button" className="h-11" disabled={flow.working || !flow.online} onClick={flow.save}>{!flow.online ? "Sedang offline" : flow.working ? "Menyimpan…" : flow.uncertain ? "Coba simpan lagi" : "Simpan transaksi"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {flow.pinOpen && <PinDialog open={flow.pinOpen} onClose={flow.resume} onSuccess={flow.resume} />}
    </>
  );
}

export function ReviewRows({ items }: { items: [string, ReactNode][] }) {
  return <dl className="divide-y rounded-lg border px-3">{items.map(([label, content]) => (
    <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-2 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-semibold">{content}</dd>
    </div>
  ))}</dl>;
}
