"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { renderArrears, type ArrearsEntry } from "@/lib/arrears-image";

export function ArrearsDownload({ entries, date, total }: { entries: ArrearsEntry[]; date: string; total: string }) {
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const files = await renderArrears(entries, date, total);
      const output = files.length === 1 ? files[0] : await zipFiles(files, date);
      const url = URL.createObjectURL(output.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = output.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success("Rekap tunggakan siap diunduh.");
    } catch {
      toast.error("Gagal membuat gambar. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return <Button type="button" className="h-11" disabled={busy || entries.length === 0} onClick={download}><Download /> {busy ? "Menyiapkan…" : "Unduh PNG"}</Button>;
}

async function zipFiles(files: { name: string; blob: Blob }[], date: string) {
  const { zip } = await import("fflate");
  const bytes = Object.fromEntries(await Promise.all(files.map(async ({ name, blob }) => [name, new Uint8Array(await blob.arrayBuffer())])));
  const zipped = await new Promise<Uint8Array>((resolve, reject) => zip(bytes, { level: 0 }, (error, data) => error ? reject(error) : resolve(data)));
  const blob = new Blob([Uint8Array.from(zipped)], { type: "application/zip" });
  return { name: `tunggakan-tepokmania-${date}.zip`, blob };
}
