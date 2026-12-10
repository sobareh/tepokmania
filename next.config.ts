import type { NextConfig } from "next";
const e2e = process.env.TEPOKMANIA_E2E === "1";
const pwaTest = process.env.TEPOKMANIA_PWA_TEST === "1";
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingExcludes: { "/*": [".tepokmania/**/*", "legacy/**/*", "**/*.xlsx", "infra/**/*"] },
  async headers() {
    const noStore = { key: "Cache-Control", value: "no-store" };
    return [
      { source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(process.env.VERCEL === "1" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ] },
      { source: "/api/:path*", headers: [noStore] },
      { source: "/sw.js", headers: [
        noStore,
        { key: "Service-Worker-Allowed", value: "/" },
        { key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self'; connect-src 'self'" },
      ] },
      { source: "/pwa/offline.html", headers: [
        { key: "X-Tepokmania-Offline", value: "1" },
        { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" },
      ] },
    ];
  },
  ...(e2e && {
    distDir: pwaTest ? ".tepokmania/pwa-next" : ".tepokmania/e2e-next",
    typescript: { tsconfigPath: "tsconfig.e2e.json" },
  }),
};
export default config;
