// AuraEats service worker: makes the site installable, keeps it
// opening without a connection, and shows push notifications (order alerts,
// Aura Points). The API and sign-in are never cached, so prices, stock,
// orders and messages are always live.
const VERSION = "aura-eats-v3";
const PUSH_CACHE = "aura-eats-push";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
// Kept across updates: dish photos never change once uploaded.
const IMAGES = "aura-eats-photos";
const PRECACHE = ["/", "/manifest.webmanifest", "/manifest-kitchens.webmanifest", "/favicon.svg", "/apple-touch-icon.png", "/aura-icon-192.png"];
const IMAGE_HOSTS = ["firebasestorage.googleapis.com", "storage.googleapis.com", "lh3.googleusercontent.com"];
const MAX_IMAGES = 400;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      // Only old copies of this worker's own caches; the push account record stays.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("aura-eats-v") && k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Pages: try the network, fall back to the saved app shell when offline.
  if (req.mode === "navigate" && url.origin === location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only the home page is the offline shell; product pages carry
          // their own titles and previews.
          if (res.ok && url.pathname === "/") {
            const copy = res.clone();
            void caches.open(SHELL).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Built files have content hashes in their names, so they never change.
  if (url.origin === location.origin && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Product photos (small copies from api/img.js) never change, so a saved
  // one is used without asking the network again.
  if (url.origin === location.origin && url.pathname === "/api/img") {
    event.respondWith(
      caches.open(IMAGES).then(async (cache) => {
        const hit = await cache.match(req.url);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) void cache.put(req.url, res.clone()).then(() => trim(IMAGES, MAX_IMAGES)).catch(() => {});
        return res;
      }),
    );
    return;
  }

  // Fonts and any other photos: show the saved copy at once, refresh it quietly.
  const font = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  const image = req.destination === "image" && IMAGE_HOSTS.includes(url.hostname);
  if (font || image) {
    const name = font ? ASSETS : IMAGES;
    event.respondWith(
      caches.open(name).then(async (cache) => {
        const hit = await cache.match(req);
        const fresh = fetch(req)
          .then((res) => {
            if (res.ok || res.type === "opaque") {
              void cache.put(req, res.clone()).then(() => image && trim(IMAGES, MAX_IMAGES));
            }
            return res;
          })
          .catch(() => hit);
        return hit || fresh;
      }),
    );
  }
  // Everything else (the API, sign-in, uploads) goes straight to the network.
});

// ---- Push notifications (Firebase Cloud Messaging) ----

// Where a tap on a notification should go.
function targetFor(data) {
  const id = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  // Kitchen staff alerts carry the kitchen id and open its live order board.
  if (id(data.merchantId) && (id(data.orderId) || /new_order|order_update/.test(String(data.alert || "")))) return `/kitchen/${data.merchantId}`;
  if (/kitchen_new_order/.test(String(data.alert || ""))) return "/kitchen";
  if (id(data.orderId)) return `/orders/${data.orderId}`;
  return "/orders";
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload;
      try {
        payload = event.data.json();
      } catch {
        return;
      }
      const data = payload.data || {};
      // Only for the account that turned notifications on in this browser.
      const record = await (await caches.open(PUSH_CACHE)).match("/push-account");
      const uid = record ? await record.text() : "";
      if (!uid || (data.recipientUid && data.recipientUid !== uid)) return;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      windows.forEach((client) => client.postMessage({ type: "AURA_PUSH", data }));
      const isOrder = /new_order/.test(String(data.alert || ""));
      await self.registration.showNotification(payload.notification?.title || "AuraEats", {
        body: payload.notification?.body || "Open AuraEats for an update.",
        icon: "/aura-icon-192.png",
        badge: "/aura-icon-192.png",
        tag: data.eventId || undefined,
        // New orders stay on screen, buzz and alert again until the kitchen deals with them.
        requireInteraction: isOrder,
        renotify: Boolean(isOrder && data.eventId),
        vibrate: isOrder ? [300, 150, 300, 150, 300] : [200],
        data: { url: targetFor(data) },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.url || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((c) => new URL(c.url).origin === location.origin);
      if (open) {
        await open.focus();
        return open.navigate(path);
      }
      return self.clients.openWindow(path);
    })(),
  );
});
