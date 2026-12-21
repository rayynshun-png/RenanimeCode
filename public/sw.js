// service worker minimal: selalu ambil dari jaringan, tampilkan pesan bila offline
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response("<meta charset=utf-8><p style='font:16px sans-serif;padding:24px'>Kamu sedang offline. Sambungkan internet lalu muat ulang.</p>", { headers: { "Content-Type": "text/html" } })));
});
