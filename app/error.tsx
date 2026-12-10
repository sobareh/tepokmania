"use client";

import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <div className="rounded-xl border bg-card p-6" role="alert">
      <h1 className="font-heading text-xl font-bold text-primary">Halaman belum dapat dimuat</h1>
      <p className="mt-2 mb-4 text-sm text-muted-foreground">Coba muat kembali halaman ini.</p>
      <Button className="h-11" onClick={() => { router.refresh(); reset(); }}><RotateCw /> Coba lagi</Button>
    </div>
  );
}
