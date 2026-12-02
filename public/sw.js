// A tiny "service worker": it keeps a copy of the app's own files in the browser,
// so the page can still open when the internet is off (after it has loaded once).
const CACHE = "statesync-shell-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // only our own files

  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res; // internet works: use it and refresh the saved copy
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("/index.html")))
  );
});
