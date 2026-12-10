"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

export function Connectivity() {
  const online = useOnline();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !window.isSecureContext || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);

  return online ? null : (
    <p role="status" className="flex items-center gap-2 rounded-lg border bg-secondary px-4 py-3 text-sm font-semibold text-primary">
      <WifiOff size={17} aria-hidden /> Sedang offline. Sambungkan kembali untuk melanjutkan.
    </p>
  );
}
