/* Gerado por scripts/build-sw.mjs. Edite scripts/sw.template.js. */
const VERSION = __VERSION__;
const URLS = __URLS__;
const CACHE = `rastro-app-${VERSION}`;

// Instala tudo ou nada: ou o app inteiro abre offline, ou esta versão não entra.
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const queue = [...URLS];
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let url; (url = queue.shift()); ) {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        await cache.put(url, res);
      }
    }));
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // Só caches do app. Mapas e trajetos ficam no IndexedDB e nunca são tocados aqui.
    for (const k of await caches.keys()) if (k.startsWith('rastro-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    // Cache primeiro: abre na hora mesmo com sinal fraco. A versão nova chega pelo ciclo do worker.
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(url.pathname)) ?? fetch(request).catch(() => cache.match('/'));
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(request, { ignoreSearch: url.pathname.startsWith('/maplibre/'), ignoreVary: true })) ?? fetch(request);
  })());
});

// Tocar no alerta traz o app para a frente.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow('/minha-trilha');
  })());
});
