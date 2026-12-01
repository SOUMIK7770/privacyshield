const CACHE_NAME = 'privacyshield-pwa-v1';
const SHARE_CACHE = 'privacyshield-share-v1';
const SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.svg', '/icon-512.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(SHELL_URLS);
      try {
        const res = await fetch('/precache-manifest.json');
        if (res.ok) {
          const urls = await res.json();
          if (Array.isArray(urls) && urls.length > 0) {
            await cache.addAll(urls);
          }
        }
      } catch {
        // Ignore in dev mode where precache-manifest.json may not exist.
      }
    }),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function handleShareTarget(request) {
  const formData = await request.formData();
  const shareCache = await caches.open(SHARE_CACHE);
  const media = formData.get('media');
  const textParts = [formData.get('title'), formData.get('text'), formData.get('url')]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .join('\n');

  if (media && typeof media === 'object' && 'arrayBuffer' in media) {
    await shareCache.put(
      '/shared-media',
      new Response(media, { headers: { 'Content-Type': media.type || 'image/png' } }),
    );
    await shareCache.delete('/shared-text');
  } else if (textParts) {
    await shareCache.put(
      '/shared-text',
      new Response(textParts, { headers: { 'Content-Type': 'text/plain;charset=utf-8' } }),
    );
    await shareCache.delete('/shared-media');
  }

  return Response.redirect('/?shared=1', 303);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(handleShareTarget(event.request));
    return;
  }

  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp.ok && url.origin === self.location.origin) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return resp;
      });
    }),
  );
});
