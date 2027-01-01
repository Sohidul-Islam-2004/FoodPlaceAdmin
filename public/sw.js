const CACHE_NAME = 'food-place-pwa-v297';
const CACHE_PREFIX = 'food-place-pwa-';
const LEGACY_CACHE_PREFIXES = ['food-place-root-', 'food-place-manager-', 'food-place-staff-', 'food-place-cashier-', 'karmi-hisab-staff-'];
const SHELL_FILES = [
  '/cashier/sync.js',
  '/shared/images/logo-clear.png',
  '/shared/css/frontdesk.css',
  '/',
  '/index.html',
  '/manifest.json',
  '/manager/',
  '/manager/index.html',
  '/manager/manager.css',
  '/shared/js/inventory.js',
  '/shared/css/inventory.css',
  '/shared/js/portal-tabs.js',
  '/shared/js/bn-search.js', '/shared/js/menu-search.js',
  '/shared/js/mainstock.js',
  '/shared/css/mainstock.css',
  '/shared/js/shops.js',
  '/shared/css/shops.css',
  '/shared/css/inline-edit.css',
  '/manager/hisab-sheet.css',
  '/manager/manager.js',
  '/manager/menu-print.js',
  '/manager/boss-report.js',
  '/manager/balance-sheet.js',
  '/staff/staff-theme.css',
  '/manager/balance-sheet.css',
  '/manager/idcard-print.js',
  '/shared/js/qr.js',
  '/shared/js/html2canvas.min.js',
  '/shared/images/signature.png',
  '/shared/images/card-logo.png',
  '/staff/',
  '/staff/index.html',
  '/staff/staff.css',
  '/staff/staff.js',
  '/cashier/',
  '/cashier/index.html',
  '/cashier/cashier.css',
  '/cashier/cashier.js',
  '/cashier/data-cache.js',
  '/cashier/receipt.js',
  '/cashier/receipt.css',
  '/cashier/analysis.js',
  '/cashier/analysis.css',
  '/shared/fonts/noto-sans-bengali-bengali-400-normal.woff2',
  '/shared/fonts/noto-sans-bengali-bengali-700-normal.woff2',
  '/shared/fonts/noto-sans-bengali-latin-400-normal.woff2',
  '/shared/fonts/noto-sans-bengali-latin-700-normal.woff2',
  '/cashier/tables.js',
  '/cashier/kot.js',
  '/cashier/tables.css',
  '/cashier/pos-theme.css',
  '/cashier/guests.js', '/cashier/floor-art.js',
  '/shared/css/theme.css',
  '/shared/js/theme.js',
  '/shared/css/sidebar.css',
  '/shared/js/sidebar.js',
  '/shared/js/api.js',
  '/shared/js/smooth.js',
  '/shared/js/utils.js',
  '/shared/js/calc.js',
  '/shared/js/calc-input.js',
  '/shared/js/bangla-menu-codes.js',
  '/shared/js/staff-pos.js',
  '/shared/images/logo.jpg',
  '/shared/images/icons/icon-192.png',
  '/shared/images/icons/icon-512.png'
];
const SHELL_PATHS = new Set(SHELL_FILES.map(path => new URL(path, self.location.origin).pathname));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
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
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.includes('/api/') || url.pathname.startsWith('/super-admin')) return;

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
