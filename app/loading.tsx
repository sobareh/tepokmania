import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Memuat halaman" className="space-y-4">
      <Skeleton className="h-8 w-44" /><Skeleton className="h-4 w-56 max-w-full" />
      <Skeleton className="h-40 w-full" />
      <div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
    </div>
  );
}
