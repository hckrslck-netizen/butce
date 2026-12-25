/* BÃ¼tÃ§e â€” Ã§evrimdÄ±ÅŸÄ± Ã¶nbellek (service worker) */
const CACHE = 'butce-v6';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/favicon-32.png',
  './vendor/tesseract/tesseract.min.js',
  './vendor/tesseract/worker.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function fromCache(request) {
  const cache = await caches.open(CACHE);
  if (request.mode === 'navigate') {
    return (await cache.match('./index.html')) || (await cache.match('./'));
  }
  return cache.match(request, { ignoreSearch: true });
}

async function refresh(request) {
  try {
    const cache = await caches.open(CACHE);
    const res = await fetch(request);
    if (res && res.status === 200) {
      if (request.mode === 'navigate') await cache.put('./index.html', res.clone());
      else await cache.put(request, res.clone());
    }
  } catch (_) {
    /* Ã§evrimdÄ±ÅŸÄ±: Ã¶nbellekteki kopya kullanÄ±lmaya devam eder */
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await fromCache(request);
    if (cached) return cached;
    try {
      const res = await fetch(request);
      if (res && res.status === 200) {
        const cache = await caches.open(CACHE);
        cache.put(request.mode === 'navigate' ? './index.html' : request, res.clone()).catch(() => {});
      }
      return res;
    } catch (_) {
      return new Response('Ã‡evrimdÄ±ÅŸÄ±sÄ±n ve bu iÃ§erik henÃ¼z Ã¶nbellekte yok.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
  event.waitUntil(refresh(request));
});
