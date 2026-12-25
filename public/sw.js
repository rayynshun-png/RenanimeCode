// service worker minimal: selalu ambil dari jaringan, tampilkan pesan bila offline
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response("<meta charset=utf-8><p style='font:16px sans-serif;padding:24px'>Kamu sedang offline. Sambungkan internet lalu muat ulang.</p>", { headers: { "Content-Type": "text/html" } })));
});

// notifikasi episode anime baru
self.addEventListener("push", e => e.waitUntil((async () => {
  let list = [];
  try { list = (await (await fetch("/api/push/news", { cache: "no-store" })).json()).data || []; } catch {}
  const fresh = list.filter(x => x.at === list[0]?.at).slice(0, 3);
  if (!fresh.length) return self.registration.showNotification("Renanime", { body: "Ada episode anime baru!", icon: "/icon-192.png", data: "/" });
  await Promise.all(fresh.map(x => self.registration.showNotification(x.title, { body: x.ep ? `Episode ${x.ep} sudah rilis` : "Episode baru sudah rilis", icon: x.poster || "/icon-192.png", image: x.poster, badge: "/favicon-48.png", tag: x.id, data: `/#/anime/${encodeURIComponent(x.slug)}` })));
})()));
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data || "/"));
});
