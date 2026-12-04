const CACHE_NAME = 'food-place-pwa-v4';
const CACHE_PREFIX = 'food-place-pwa-';
const LEGACY_CACHE_PREFIXES = ['food-place-root-', 'food-place-manager-', 'food-place-staff-', 'food-place-cashier-', 'karmi-hisab-staff-'];
const SHELL_FILES = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manager/',
  '/manager/index.html',
  '/manager/style.css',
  '/manager/app.js',
  '/manager/manifest.json',
  '/manager/logo.jpg',
  '/manager/icon-192.png',
  '/manager/icon-512.png',
  '/staff/',
  '/staff/index.html',
  '/staff/style.css',
  '/staff/app.js',
  '/staff/manifest.json',
  '/staff/logo.jpg',
  '/staff/icon-192.png',
  '/staff/icon-512.png',
  '/cashier/maintenance.html',
  '/cashier/style.css',
  '/cashier/app.js',
  '/cashier/manifest.json',
  '/cashier/logo.jpg',
  '/cashier/icon-192.png',
  '/cashier/icon-512.png'
];
const SHELL_PATHS = new Set(SHELL_FILES.map(path => new URL(path, self.location.origin).pathname));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_FILES)));
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => (key.startsWith(CACHE_PREFIX) || LEGACY_CACHE_PREFIXES.some(prefix => key.startsWith(prefix))) && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (!response.ok || url.pathname.startsWith('/cashier')) return response;
          return caches.open(CACHE_NAME)
            .then(cache => cache.put(request, response.clone()))
            .then(() => response);
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const route = url.pathname.startsWith('/manager') ? '/manager/index.html'
            : url.pathname.startsWith('/staff') ? '/staff/index.html'
              : url.pathname.startsWith('/cashier') ? '/cashier/maintenance.html'
                : '/index.html';
          return (await caches.match(route)) || Response.error();
        })
    );
    return;
  }

  if (!SHELL_PATHS.has(url.pathname)) return;
  // নেটওয়ার্ক আগে: সবসময় নতুন app.js/style.css আসে; অফলাইনে থাকলে ক্যাশ থেকে চলে
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) return caches.match(request).then(cached => cached || response);
        return caches.open(CACHE_NAME)
          .then(cache => cache.put(request, response.clone()))
          .then(() => response);
      })
      .catch(() => caches.match(request).then(cached => cached || Response.error()))
  );
});
