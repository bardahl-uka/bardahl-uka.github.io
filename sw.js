const CACHE_NAME = 'bardahl-combined-v308-fewer-requests';
const CACHE_PREFIX = 'bardahl-combined-';
const CORE = ['./', './index.html', './styles.min.css', './js/bundle.min.js', './manifest.webmanifest', './icon.svg', './manager-title.svg', './manager-title-pink.svg', './wordmark.svg', './bardahl-title.svg', './bardahl-title-pink.svg', './bardahl-oil-title.svg', './bardahl-oil-title-pink.svg', './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png'];
const ASSETS_URL = new URL('./assets/', self.registration.scope).href;
const CORE_URLS = new Set(CORE.map(path => new URL(path, self.registration.scope).href));
// Supabase client library from CDN: cache it so the app shell can start offline.
// kept across app updates (name does not start with CACHE_PREFIX)
const LIB_CACHE = 'bardahl-lib-supabase-2.120.0';
const SUPABASE_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js';
// Photos from Supabase Storage (report photos, chat photos, oil invoices). Every file has its own
// name and is never overwritten, so a photo downloaded once is kept on the device and shown from
// there, even after its signed link is renewed. Kept across app updates; the oldest go first.
const IMG_CACHE = 'bardahl-img-v1', IMG_MAX = 600;
const IMG_SIGN = 'https://tbkzbypuxrgqwpledwuk.supabase.co/storage/v1/object/sign/';
const IMG_BUCKETS = ['post-reports/', 'chat-media/', 'oil-invoices/'];
function imageKey(url) {
  if (!url.startsWith(IMG_SIGN)) return null;
  const path = url.slice(IMG_SIGN.length).split('?')[0];
  if (!IMG_BUCKETS.some(b => path.startsWith(b)) || !/\.(jpe?g|png|webp)$/i.test(path)) return null;
  return IMG_SIGN + path;
}
async function trimImages(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - IMG_MAX; i++) await cache.delete(keys[i]);
}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(SUPABASE_LIB)) {
    // fixed library version: serve from cache, download once
    event.respondWith(caches.open(LIB_CACHE).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
      return response;
    }));
    return;
  }
  const imgKey = imageKey(request.url);
  if (imgKey) {
    event.respondWith(caches.open(IMG_CACHE).then(async cache => {
      const cached = await cache.match(imgKey);
      if (cached) return cached;
      const response = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
      if (response.ok) { await cache.put(imgKey, response.clone()); event.waitUntil(trimImages(cache).catch(() => {})); }
      return response;
    }).catch(() => fetch(request)));
    return;
  }
  if (request.url.startsWith(ASSETS_URL)) {
    event.respondWith(caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
    return;
  }
  if (!CORE_URLS.has(request.url)) return;
  // 'no-cache': always revalidate with the server (cheap 304 when unchanged), so edits show up right away
  const network = fetch(request, { cache: 'no-cache' });
  event.waitUntil(network.then(async response => {
    if (response.ok) { const cache = await caches.open(CACHE_NAME); await cache.put(request, response.clone()); }
  }).catch(() => {}));
  event.respondWith(network.catch(async () => {
    const cache = await caches.open(CACHE_NAME), cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') { const page = await cache.match(new URL('./index.html', self.registration.scope).href); if (page) return page; }
    return Response.error();
  }));
});
// Push-уведомления «Остаток масла»: показать уведомление и цифру на значке приложения.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: 'BARDAHL', body: event.data && event.data.text() }; }
  const title = data.title || 'BARDAHL · Масло';
  const options = {
    body: data.body || '',
    icon: 'icon-192.png', badge: 'icon-192.png',
    tag: data.tag || 'oil', renotify: true,
    data: { url: data.url || './?tab=oil' }
  };
  const jobs = [self.registration.showNotification(title, options)];
  // Пришло уведомление, а приложение не на экране — запомним раздел: при следующем открытии приложение откроет его само.
  jobs.push(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(list => list.some(c => c.visibilityState === 'visible' && c.focused) ? null : setPendingOpen(options.data.url)).catch(() => {}));
  if (typeof data.count === 'number' && self.navigator && self.navigator.setAppBadge) {
    jobs.push((data.count ? self.navigator.setAppBadge(data.count) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  event.waitUntil(Promise.all(jobs));
});
// Куда открыть приложение после уведомления (читает js/open-target.js).
const META_CACHE = 'bardahl-meta';
function setPendingOpen(url) {
  const key = new URL('__pending-open', self.registration.scope).href;
  const abs = new URL(url || './?tab=oil', self.registration.scope).href;
  return caches.open(META_CACHE).then(c => c.put(key, new Response(JSON.stringify({ url: abs, t: Date.now() }), { headers: { 'Content-Type': 'application/json' } })));
}
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './?tab=oil', self.registration.scope).href;
  event.waitUntil(setPendingOpen(target).catch(() => {}).then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true })).then(list => {
    for (const c of list) { if (c.url.startsWith(self.registration.scope)) { c.postMessage({ type: 'check-open' }); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
