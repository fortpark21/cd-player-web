// Service worker ของ DiscBinder: ทำให้ติดตั้งเป็นแอปได้ และเปิดหน้าแอปได้แม้เน็ตหลุดชั่วคราว
// ใช้ "เน็ตก่อน แคชทีหลัง" → อัปเดตเว็บเมื่อไรผู้ใช้ได้ของใหม่ทันที (ไม่ต้องล้างแคช)
// ไม่แตะคำขอไปเว็บอื่น (YouTube, Supabase, ฟอนต์) — ข้อมูล YouTube ต้องไม่ถูกเก็บค้างตามข้อตกลง
const CACHE = 'cdp-shell-v1';
const SHELL = ['./', 'index.html', 'privacy.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && !u.search) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
