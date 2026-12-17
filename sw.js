/* PixelSpace service worker: сеть в первую очередь, кэш — запасной вариант (офлайн-заглушка) */
const CACHE = "pixelspace-v40";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
  "./css/01-base.css?v=53", "./css/02-theme.css?v=53", "./css/03-mobile.css?v=53", "./css/04-calls-voice.css?v=53", "./css/05-community.css?v=53", "./css/06-games-clips.css?v=53", "./css/07-night.css?v=53", "./css/08-admin.css?v=53", "./js/00-i18n.js?v=53", "./js/01-core.js?v=53", "./js/02-shell.js?v=53", "./js/03-calls.js?v=53", "./js/04-voice.js?v=53", "./js/05-status-lfg-events.js?v=53", "./js/06-chat-media.js?v=53", "./js/07-rewards.js?v=53", "./js/08-security-pwa.js?v=53", "./js/09-server-tools.js?v=53", "./js/10-groups.js?v=53", "./js/11-profile-games.js?v=53", "./js/11a-library.js?v=53", "./js/11b-social.js?v=53", "./js/12-tournaments-season.js?v=53", "./js/13-search-clips.js?v=53", "./js/14-watch-minigames.js?v=53", "./js/15-server-extras.js?v=53", "./js/16-support-auth-profile.js?v=53", "./js/17-chat.js?v=53", "./js/18-friends-dm.js?v=53", "./js/19-archive-market-feed.js?v=53", "./js/20-wallet-bots.js?v=53", "./js/21-moderation.js?v=53", "./js/22-servers.js?v=53", "./js/23-appeals-account.js?v=53", "./js/23a-admin-tools.js?v=53", "./js/24-start-admin.js?v=53", "./i18n/pl.js?v=53", "./i18n/en.js?v=53"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase и CDN не кэшируем
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match("./index.html")))
  );
});

/* V31: push-уведомления */
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "PixelSpace", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "PixelSpace", { body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: d.tag || "ps", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) { if ("focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
