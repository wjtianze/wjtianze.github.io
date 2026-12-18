// Replace the previous site's offline worker and retire its caches.
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => /^tz-site-(core|pack)-/.test(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
    await self.registration.unregister();
  })());
});
