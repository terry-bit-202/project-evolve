// Project Evolve service worker: works offline and checks for payments due soon.
const CACHE = 'evolve-v6';
const SHELL = ['./', './index.html', './config.js', './manifest.webmanifest', './terms.html', './privacy.html', './refund.html',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './vendor/supabase-js-2.45.4/supabase.js', './vendor/supabase-js-2.45.4/591.supabase.js', './vendor/fonts/fonts.css',
  './vendor/fonts/inter-latin-wght-normal.woff2', './vendor/fonts/plus-jakarta-sans-latin-wght-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Only this site's own files are cached. Login, data and payment requests always go to the network.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});

// ---- reminders in the background (Chrome / Edge on Android and computers, installed app, Premium only) ----
function readState() {
  return new Promise(res => {
    const r = indexedDB.open('evolve', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => {
      const g = r.result.transaction('kv').objectStore('kv').get('state');
      g.onsuccess = () => res(g.result || null); g.onerror = () => res(null);
    };
    r.onerror = () => res(null);
  });
}
async function checkDue() {
  const S = await readState();
  if (!S || !S.premium || !Array.isArray(S.items)) return;
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  for (const it of S.items) {
    const [y0, m0] = String(it.start).split('-').map(Number);
    for (let k = 0; k < it.months; k++) {
      const i = y0 * 12 + m0 - 1 + k, y = Math.floor(i / 12), m = i % 12;
      const d = new Date(y, m, Math.min(it.day, dim(y, m)));
      if (d < today) continue;
      const days = Math.round((d - today) / 864e5);
      if (days <= it.remind) {
        let amt; try { amt = new Intl.NumberFormat(undefined, { style: 'currency', currency: S.currency }).format(it.amount); } catch (e) { amt = it.amount + ' ' + S.currency; }
        const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days';
        await self.registration.showNotification('Payment coming up', {
          body: `${it.name}: ${amt} will be taken ${when}${it.lender ? ' by ' + it.lender : ''}.`,
          icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: it.id + '@' + d.toDateString()
        });
      }
      break;
    }
  }
}
self.addEventListener('periodicsync', e => { if (e.tag === 'evolve-check') e.waitUntil(checkDue()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow('./#payments')));
});
