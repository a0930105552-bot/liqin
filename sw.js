/*
 * 禮勤 Service Worker
 * - 離線快取（App 外殼）；更新版本只換快取，不會碰 IndexedDB 裡的訂單資料
 * - 背景提醒：雲端推播喚醒（iPhone 16.4+ 主畫面、Android、電腦），Android 另有定期背景檢查
 */
importScripts('./js/shared.js');

const VERSION = '1.3.0'; // 發布新版時請用 tools/release.mjs 更新
const CACHE = 'liqin-shell-' + VERSION;

// ASSETS-START（由 tools/release.mjs 自動產生，請勿手動編輯）
const ASSETS = [
  './',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './index.html',
  './js/app.js',
  './js/export.js',
  './js/push-config.js',
  './js/qr.js',
  './js/reminders.js',
  './js/shared.js',
  './js/store.js',
  './js/theme.js',
  './js/ui.js',
  './js/version.js',
  './js/views/calendar.js',
  './js/views/home.js',
  './js/views/install.js',
  './js/views/order.js',
  './js/views/pay.js',
  './js/views/settings.js',
  './js/views/stats.js',
  './js/zip.js',
  './manifest.webmanifest',
];
// ASSETS-END

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
  // 不自動 skipWaiting：由使用者在 App 內按「更新」，避免使用中途被換版
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // 只刪除「舊版本的程式快取」；訂單資料在 IndexedDB，不受影響
    await Promise.all(keys.filter((k) => k.startsWith('liqin-shell-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('./index.html').then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});

/* ---------- 背景提醒 ---------- */
async function checkReminders() {
  const db = await LQ.openDB();
  try {
    const due = await LQ.claimDue(db);
    for (const r of due) {
      const t = LQ.reminderText(r.order);
      await self.registration.showNotification(t.title, {
        body: t.body, tag: r.key, icon: './icons/icon-192.png', badge: './icons/icon-192.png',
        data: { orderId: r.order.id },
      });
    }
    return { db, count: due.length };
  } catch (e) { db.close(); throw e; }
}

// Android：系統定期喚醒檢查（盡力而為）
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'liqin-reminder') event.waitUntil(checkReminders().then((r) => r.db.close()));
});

// 雲端推播：伺服器在提醒時間送來「空的」喚醒訊息，通知內容由本機資料產生（訂單不上傳）。
// 推播規定每次都要顯示通知；若這則提醒剛才已在 App 內顯示過，就用相同標籤「替換」原本那則，
// 手機不會再響一次，也就不會重複通知。
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const { db, count } = await checkReminders();
    try {
      if (count) return;
      const recent = (await LQ.getAll(db, 'notified'))
        .filter((n) => n.at > Date.now() - 12 * 3600 * 1000).sort((a, b) => b.at - a.at)[0];
      const order = recent && (await LQ.get(db, 'orders', recent.orderId));
      if (order) {
        const t = LQ.reminderText(order);
        await self.registration.showNotification(t.title, {
          body: t.body, tag: recent.key, renotify: false, silent: true,
          icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { orderId: order.id },
        });
      } else {
        await self.registration.showNotification('禮勤', {
          body: '派遣提醒已更新，請開啟禮勤查看。', tag: 'liqin-sync', silent: true,
          icon: './icons/icon-192.png', badge: './icons/icon-192.png',
        });
      }
    } finally { db.close(); }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const id = event.notification.data && event.notification.data.orderId;
  const target = new URL(id ? './#/order/' + id : './', self.registration.scope).href;
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if ('focus' in c) { await c.focus(); if ('navigate' in c) c.navigate(target); return; }
    }
    await self.clients.openWindow(target);
  })());
});
