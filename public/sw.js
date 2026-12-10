const offlineUrl = "/pwa/offline.html";
const offlinePrefix = "tepokmania-offline-";
const offlineCache = offlinePrefix + "1";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch(offlineUrl, { cache: "reload", redirect: "error" });
    if (!response.ok || response.headers.get("x-tepokmania-offline") !== "1") {
      throw new Error("Static offline page unavailable.");
    }
    await (await caches.open(offlineCache)).put(offlineUrl, response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(offlinePrefix) && key !== offlineCache).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.mode !== "navigate" ||
      url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => {
    return (await (await caches.open(offlineCache)).match(offlineUrl)) ?? Response.error();
  }));
});
