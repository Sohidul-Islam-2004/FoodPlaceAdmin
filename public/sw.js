const CACHE_NAME = 'food-place-pwa-v12';
const CACHE_PREFIX = 'food-place-pwa-';
const LEGACY_CACHE_PREFIXES = ['food-place-root-', 'food-place-manager-', 'food-place-staff-', 'food-place-cashier-', 'karmi-hisab-staff-'];
const SHELL_FILES = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manager/',
  '/manager/index.html',
  '/manager/manager.css',
  '/manager/manager.js',
  '/staff/',
  '/staff/index.html',
  '/staff/staff.css',
  '/staff/staff.js',
  '/cashier/',
  '/cashier/index.html',
  '/cashier/cashier.css',
  '/cashier/cashier.js',
  '/shared/css/theme.css',
  '/shared/js/api.js',
  '/shared/js/utils.js',
  '/shared/js/notice-push.js',
  '/shared/js/staff-pos.js',
  '/shared/css/notice.css',
  '/manager/notice-admin.js',
  '/staff/notice-staff.js',
  '/shared/images/logo.jpg',
  '/shared/images/icons/icon-192.png',
  '/shared/images/icons/icon-512.png'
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
              : url.pathname.startsWith('/cashier') ? '/cashier/index.html'
                : '/index.html';
          return (await caches.match(route)) || Response.error();
        })
    );
    return;
  }

  if (!SHELL_PATHS.has(url.pathname)) return;
  // Network-first keeps static files fresh while preserving offline access.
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

// ---------- পুশ নোটিফিকেশন (অ্যাপ বন্ধ বা অফলাইন থাকলেও ফোনে আসে) ----------
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'ফুড প্লেস', {
    body: data.body || '',
    icon: '/shared/images/icons/icon-192.png',
    badge: '/shared/images/icons/icon-192.png',
    tag: data.tag || 'food-place-notice',
    renotify: true,
    lang: 'bn',
    data: { url: data.url || '/staff/#notice' }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/staff/#notice', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      const open = clients.find(client => new URL(client.url).pathname.startsWith('/staff'));
      if (open) {
        open.postMessage({ type: 'OPEN_NOTICE' });
        return open.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
