import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", start_url: "/", scope: "/", display: "standalone", lang: "id",
    name: "Tepokmania Sports", short_name: "Tepokmania",
    description: "Kas klub dan riwayat mabar Tepokmania.",
    theme_color: "#15382d", background_color: "#f6f8f5",
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
