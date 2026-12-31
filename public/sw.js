// Airbuddy service worker: shows ride alerts and opens the right screen when tapped.

// The opening screen (public/open.html), kept on the phone so the Home Screen app shows the
// Airbuddy plane at once instead of a black screen while the server wakes up.
const SHELL = "/open.html";
const SHELL_CACHE = "airbuddy-shell-v1";
// The page the Home Screen app opens on (manifest start_url).
const START_PATHS = ["/trips"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.add(new Request(SHELL, { cache: "reload" })))
      // Without the copy the app simply opens as before; alerts must keep working either way.
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("airbuddy-shell-") && n !== SHELL_CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  ),
);

let shellShownAt = 0;

// App start: when the start page opens and no Airbuddy window is open yet, show the saved
// opening screen straight away. It then loads the real page, which this lets through to the server.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.mode !== "navigate" || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !START_PATHS.includes(url.pathname)) return;
  event.respondWith(
    (async () => {
      try {
        // Never twice in a row, so the opening screen's own reload always reaches the server.
        if (Date.now() - shellShownAt > 8000) {
          const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          if (windows.length === 0) {
            const shell = await caches.match(SHELL, { cacheName: SHELL_CACHE });
            if (shell) {
              shellShownAt = Date.now();
              return shell;
            }
          }
        }
      } catch {
        // Fall through to the network.
      }
      return fetch(req);
    })(),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Airbuddy", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Airbuddy";
  // Ride safety reminders get a button that opens the Safety sheet (Android and desktop; iPhone shows none).
  const safety = typeof data.tag === "string" && data.tag.startsWith("safety-");
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/trips" },
      actions: safety ? [{ action: "share", title: "Share live location" }] : [],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/trips", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          return w.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
