// 禮勤 提醒（網頁端）
// 第一層（所有裝置）：開啟／切回 App 時檢查；App 開著時於提醒時間準時跳出。
// 背景（關閉 App 後）：見 docs/提醒功能說明.md
//   - Android Chrome 已安裝：Periodic Background Sync（盡力而為，不保證準時）
//   - 所有裝置：匯出 .ics 到手機內建行事曆，由系統行事曆在背景準時提醒（最可靠、免費）
import { state } from './store.js';
import { esc, ICONS } from './ui.js';

const L = self.LQ;
let timer = null;
const shown = [];

export const notifySupported = () => 'Notification' in window;
export const notifyPermission = () => (notifySupported() ? Notification.permission : 'unsupported');

export async function requestPermission() {
  if (!notifySupported()) return 'unsupported';
  const p = await Notification.requestPermission();
  if (p === 'granted') await registerPeriodic();
  return p;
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
}
