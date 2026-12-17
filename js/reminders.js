// 禮勤 提醒（網頁端）
// 第一層（所有裝置）：開啟／切回 App 時檢查；App 開著時於提醒時間準時跳出。
// 第二層（關閉 App 後）：雲端推播（免費 Cloudflare Worker，見 docs/雲端推播設定.md）
//   伺服器只知道「幾點要喚醒這台手機」，到時送出空的喚醒訊息；通知內容由手機本機的資料產生。
//   iPhone 需 iOS 16.4 以上且已加入主畫面；Android Chrome、電腦 Chrome／Edge 皆可。
// 其他備援：Android Periodic Background Sync（盡力而為）、匯出 .ics 到手機行事曆。
import { state } from './store.js';
import { esc, ICONS } from './ui.js';
import { PUSH_SERVER } from './push-config.js';

const L = self.LQ;
let timer = null;
const shown = [];

export const notifySupported = () => 'Notification' in window;
export const notifyPermission = () => (notifySupported() ? Notification.permission : 'unsupported');

// 必須在按鈕點擊中呼叫：iPhone 只允許在使用者點擊時詢問通知權限
export async function requestPermission() {
  if (!notifySupported()) return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') {
    // 已取得伺服器金鑰時，直接訂閱推播（會同時跳出權限詢問），避免 iPhone 因等待而不允許詢問
    if (pushAvailable() && localStorage.getItem(LS_KEY)) {
      try { await subscribePush(); } catch (e) { console.warn(e); }
      p = Notification.permission;
      if (p === 'default') p = await Notification.requestPermission();
    } else {
      p = await Notification.requestPermission();
    }
  }
  if (p === 'granted') {
    await registerPeriodic();
    if (pushAvailable()) await enablePush().catch((e) => console.warn(e));
  }
  return p;
}

/* ---------------- 雲端推播 ---------------- */
const LS_ID = 'liqin-push-id';      // 本裝置的隨機代號
const LS_KEY = 'liqin-push-key';    // 伺服器公鑰
const LS_SENT = 'liqin-push-sent';  // 上次同步的內容（避免重複上傳）
const LS_OFF = 'liqin-push-off';    // 使用者手動關閉雲端推播
const server = () => PUSH_SERVER.replace(/\/+$/, '');

export const pushConfigured = () => !!PUSH_SERVER;
export const pushAvailable = () => pushConfigured() && 'serviceWorker' in navigator && 'PushManager' in window && notifySupported();

function deviceId() {
  let id = localStorage.getItem(LS_ID);
  if (!id) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    id = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(LS_ID, id);
  }
  return id;
}

const keyBytes = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)), (c) => c.charCodeAt(0));

async function fetchKey() {
  const r = await fetch(server() + '/key', { cache: 'no-store' });
  if (!r.ok) throw new Error('推播伺服器沒有回應');
  const { key } = await r.json();
  if (!key) throw new Error('推播伺服器設定不完整');
  return key;
}

// 預先取得伺服器公鑰（之後點「允許通知」時才能立即訂閱）
export async function prefetchKey() {
  if (!pushAvailable()) return null;
  try {
    const key = await fetchKey();
    const old = localStorage.getItem(LS_KEY);
    localStorage.setItem(LS_KEY, key);
    return { key, changed: !!old && old !== key };
  } catch { return null; }
}

async function subscribePush() {
  const key = localStorage.getItem(LS_KEY) || (await fetchKey());
  localStorage.setItem(LS_KEY, key);
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const subKey = sub && sub.options && sub.options.applicationServerKey;
  if (sub && subKey) {
    const a = new Uint8Array(subKey), b = keyBytes(key);
    if (a.length !== b.length || a.some((x, i) => x !== b[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  return sub;
}

// 開啟雲端推播並立即同步
export async function enablePush() {
  if (!pushAvailable()) return false;
  localStorage.removeItem(LS_OFF);
  await subscribePush();
  localStorage.removeItem(LS_SENT);
  return syncPush();
}

export async function disablePush() {
  localStorage.setItem(LS_OFF, '1');
  localStorage.removeItem(LS_SENT);
  try {
    await fetch(server() + '/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: deviceId() }) });
  } catch {}
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await sub.unsubscribe();
  } catch {}
}

// 'unconfigured' | 'unsupported' | 'need-permission' | 'off' | 'on'
export async function pushStatus() {
  if (!pushConfigured()) return 'unconfigured';
  if (!pushAvailable()) return 'unsupported';
  if (Notification.permission !== 'granted') return 'need-permission';
  if (localStorage.getItem(LS_OFF)) return 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub && localStorage.getItem(LS_SENT) ? 'on' : 'off';
  } catch { return 'off'; }
}

// 要交給伺服器的資料：只有「未來的提醒時間點」，不含任何訂單內容
export function pushTimes(orders, settings, now = Date.now()) {
  if (!settings.reminderEnabled) return [];
  const set = new Set();
  for (const r of L.upcomingReminders(orders, settings)) {
    const at = r.at.getTime();
    if (at > now && r.start.getTime() > at) set.add(at);
  }
  return [...set].sort((a, b) => a - b).slice(0, 300);
}

let syncing = null;
let syncTimer = null;
// 訂單或設定變更後，把新的提醒時間點同步到伺服器（內容沒變就不重複上傳）
export async function syncPush() {
  if (!pushAvailable() || Notification.permission !== 'granted' || localStorage.getItem(LS_OFF)) return false;
  if (syncing) await syncing.catch(() => {});
  syncing = (async () => {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await subscribePush();
    const payload = { id: deviceId(), endpoint: sub.endpoint, times: pushTimes(state.orders, state.settings) };
    const sig = JSON.stringify(payload);
    const last = JSON.parse(localStorage.getItem(LS_SENT) || 'null');
    // 內容相同且 1 天內同步過就略過；每天至少同步一次，讓伺服器知道這台手機還在使用
    if (last && last.sig === sig && Date.now() - last.at < 86400000) return true;
    const r = await fetch(server() + '/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: sig });
    if (!r.ok) throw new Error('同步失敗 ' + r.status);
    localStorage.setItem(LS_SENT, JSON.stringify({ sig, at: Date.now() }));
    return true;
  })();
  try { return await syncing; } finally { syncing = null; }
}

function queueSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncPush().catch((e) => console.warn('推播同步', e.message)), 1500);
}

async function showNotification(title, body, tag, orderId) {
  if (notifyPermission() !== 'granted') return false;
  const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { orderId } };
  try {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg) { await reg.showNotification(title, opts); return true; }
    new Notification(title, opts);
    return true;
  } catch (e) { console.warn(e); return false; }
}

export async function testNotification() {
  return showNotification('禮勤 測試通知', '通知功能正常。派遣前一天會依設定時間提醒您。', 'liqin-test');
}

export async function checkNow() {
  if (!state.db) return [];
  let due = [];
  try { due = await L.claimDue(state.db); } catch (e) { console.warn(e); }
  for (const r of due) {
    const t = L.reminderText(r.order);
    await showNotification(t.title, t.body, r.key, r.order.id);
    shown.push({ ...t, id: r.order.id });
  }
  if (due.length) renderBanner();
  updateBadge();
  return due;
}

function renderBanner() {
  const el = document.getElementById('banner');
  el.innerHTML = shown.slice(-3).map((t, i) => `<div class="banner">${ICONS.bell}
    <a class="grow" href="#/order/${esc(t.id)}"><b>${esc(t.title)}</b><br>${esc(t.body)}</a>
    <button type="button" data-close="${i}" aria-label="關閉">✕</button></div>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('[data-close]');
    if (b) { shown.splice(shown.length - Math.min(3, shown.length) + (+b.dataset.close), 1); renderBanner(); }
  };
}

// App 開啟期間：排定下一個提醒的計時器（資料或設定變更時會重新排定）
export function schedule() {
  clearTimeout(timer);
  queueSync();
  const now = Date.now();
  const next = L.upcomingReminders(state.orders, state.settings).find((r) => r.at.getTime() > now && r.start.getTime() > now);
  if (!next || !state.settings.reminderEnabled) return;
  const delay = Math.min(next.at.getTime() - now + 500, 6 * 3600 * 1000);
  timer = setTimeout(async () => { await checkNow(); schedule(); }, delay);
}

export async function registerPeriodic() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return false;
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return false;
    await reg.periodicSync.register('liqin-reminder', { minInterval: 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}

export async function periodicStatus() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !('periodicSync' in reg)) return 'unsupported';
    const tags = await reg.periodicSync.getTags();
    return tags.includes('liqin-reminder') ? 'on' : 'off';
  } catch { return 'unsupported'; }
}

// 主畫面圖示的數字徽章：明日派遣筆數（iOS 16.4+ 主畫面 App、Android Chrome 支援）
export function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const tmr = L.ymd(L.addDays(new Date(), 1));
  const n = state.orders.filter((o) => o.date === tmr && (o.status === 'pending' || o.status === 'confirmed')).length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

export function start() {
  checkNow();
  schedule();
  L.pruneNotified(state.db).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { checkNow(); schedule(); }
  });
  if (notifyPermission() === 'granted') registerPeriodic();
  // 伺服器金鑰若更換（例如伺服器重建），自動重新訂閱
  prefetchKey().then((k) => {
    if (k && k.changed && notifyPermission() === 'granted' && !localStorage.getItem(LS_OFF)) enablePush().catch(() => {});
  });
}
