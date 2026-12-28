/* العمل دون إنترنت: يجلب من الشبكة أولاً، ويستخدم النسخة المخزنة عند انقطاعها */
const CACHE = 'tasks-v2';
const FILES = ['main.html', 'style.css', 'i18n.js', 'script.js', 'manifest.json', 'assets/icon-192.png', 'assets/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
