/* TradeMatrix Pro — Service Worker
   Strategiya:
   - App shell (sahifalar, ikonkalar) — cache-first
   - CDN kutubxonalar (Supabase, Chart.js) — stale-while-revalidate
   - Supabase API / Storage (ma'lumotlar) — har doim tarmoqdan (cache qilinmaydi)
   Versiyani o'zgartirsangiz eski cache avtomatik tozalanadi. */
const VERSION = 'tm-v1.0.0';
const SHELL = 'tm-shell-' + VERSION;
const RUNTIME = 'tm-runtime-' + VERSION;

const SHELL_ASSETS = [
  './',
  './index.html',
  './app.html',
  './offline.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon-180.png',
  './favicon-32.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(SHELL_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 1) Supabase API/Storage — hech qachon cache qilinmaydi (jonli ma'lumot)
  if (/supabase\.(co|in)/.test(url.hostname)) return;

  // 2) HTML navigatsiya — network-first, oflaynda offline.html
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((m) => m || caches.match('./offline.html')))
    );
    return;
  }

  // 3) CDN kutubxonalar — stale-while-revalidate
  if (url.hostname.includes('cdn.jsdelivr.net') || url.hostname.includes('fonts.')) {
    e.respondWith(
      caches.open(RUNTIME).then(async (c) => {
        const cached = await c.match(req);
        const network = fetch(req).then((res) => { c.put(req, res.clone()); return res; }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // 4) Qolgan same-origin so'rovlar — cache-first
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req).then((m) => m || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(RUNTIME).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./offline.html')))
    );
  }
});

// Sahifadan "yangilash" buyrug'i kelsa
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
