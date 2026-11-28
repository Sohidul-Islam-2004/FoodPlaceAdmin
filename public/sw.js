// কর্মী হিসাব — সার্ভিস ওয়ার্কার: অ্যাপের কাঠামো (HTML/CSS/JS) ক্যাশ করে, ডেটা (/api) কখনো ক্যাশ করে না।
// ফাইল বদলালে নিচের সংখ্যা বাড়িয়ে দিন (v1 → v2), তাহলে সবার ফোনে নতুন ফাইল আসবে।
const CACHE = 'karmi-hisab-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// নেটওয়ার্ক আগে (সবসময় নতুন ফাইল), নেট না থাকলে ক্যাশ থেকে
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : null)).then(r => r || Response.error()))
  );
});
