const VERSION = 'mishkat-mini-offline-v2';
const SHELL_CACHE = VERSION + '-shell';
const RUNTIME_CACHE = VERSION + '-runtime';
const APP = new URL('./Mishkat-Mini.html', self.registration.scope).href;
const SHELL = [
  APP,
  new URL('./manifest.webmanifest', self.registration.scope).href,
  new URL('./mishkat-icon.svg', self.registration.scope).href,
  new URL('./mishkat-icon-192.png', self.registration.scope).href,
  new URL('./mishkat-icon-512.png', self.registration.scope).href,
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    for (const url of SHELL) {
      try { await cache.add(new Request(url, {cache: 'reload'})); } catch (e) { /* continue; install remains resilient */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('mishkat-mini-offline-') && ![SHELL_CACHE, RUNTIME_CACHE].includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isMedia = req.destination === 'audio' || /\.(mp3|m4a|ogg|wav|mp4)(\?|$)/i.test(url.href);
  if (isMedia) return; // audio remains online-only; do not fill storage with large media.

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const live = await fetch(req);
        if (live && live.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(req, live.clone()).catch(() => {});
          return live;
        }
      } catch (_) {}
      const cache = await caches.open(SHELL_CACHE);
      return (await cache.match(req)) || (await cache.match(APP)) || Response.error();
    })());
    return;
  }

  const isFontOrStyle = ['style','font','script','image'].includes(req.destination);
  const isData = /\.(json)(\?|$)/i.test(url.pathname) || /api\.alquran\.cloud|theshia\.org|quranpedia|cdn\.jsdelivr\.net|raw\.githubusercontent\.com/.test(url.hostname);
  if (!sameOrigin && !isFontOrStyle && !isData) return;

  event.respondWith((async () => {
    const cache = await caches.open(RUNTIME_CACHE);
    try {
      const live = await fetch(req);
      const type = live.headers.get('content-type') || '';
      if (live.ok && !/audio|video/i.test(type) && (sameOrigin || /json|text\/css|javascript|font/i.test(type))) {
        try { await cache.put(req, live.clone()); } catch (_) {}
      }
      return live;
    } catch (_) {
      const saved = await cache.match(req);
      if (saved) return saved;
      throw _;
    }
  })());
});