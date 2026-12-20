// Reminders (taskly/reminders.py, src/push.ts): the service worker that vite-plugin-pwa makes loads this file
// (workbox.importScripts in vite.config.ts). The server sends JSON: { title, body, tag, url }.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Taskly", {
      body: data.body || "",
      tag: data.tag || undefined, // a newer one with the same tag takes the older's place
      icon: "/pwa-192x192.png",
      badge: "/pwa-64x64.png",
      data: { url: data.url || "/" },
    }),
  );
});

// A tap opens Taskly: the window already open, else a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
