import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import { Shell } from "@/components/tepokmania/shell";
import { Connectivity } from "@/components/tepokmania/connectivity";
import { Toaster } from "@/components/ui/sonner";
import { hasGrant } from "@/lib/security/request";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Tepokmania Sports", template: "%s | Tepokmania Sports" },
  description: "Kas, saldo pemain, dan riwayat mabar Tepokmania Badminton Club.",
  icons: { icon: "/pwa/icon-192.png", apple: "/pwa/apple-180.png" },
  appleWebApp: { capable: true, title: "Tepokmania", statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#15382d" };
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>
        <Shell unlocked={await hasGrant()}><Connectivity />{children}</Shell>
        <Toaster position="top-center" containerAriaLabel="Pemberitahuan" richColors />
      </body>
    </html>
  );
}
