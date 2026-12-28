// 禮勤 主程式：路由、啟動、版本更新
import { state, init, onChange, dailySnapshot, requestPersist } from './store.js';
import { applyTheme, renderBrand } from './theme.js';
import * as reminders from './reminders.js';
import { home } from './views/home.js';
import { calendar } from './views/calendar.js';
import { orderForm, orderDetail } from './views/order.js';
import { stats, company } from './views/stats.js';
import { person, mine, people } from './views/pay.js';
import { settings } from './views/settings.js';
import { install } from './views/install.js';
import { esc } from './ui.js';

const routes = { home, calendar, new: orderForm, edit: orderForm, order: orderDetail, stats, company, person, mine, people, settings, install };
const TAB = { home: 'home', calendar: 'calendar', new: 'new', edit: 'calendar', order: 'calendar', stats: 'stats', company: 'stats', person: 'stats', mine: 'stats', people: 'stats', settings: 'settings', install: 'settings' };

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [path, q] = h.split('?');
  const parts = path.split('/');
  return { name: parts[0] || 'home', arg: decodeURIComponent(parts.slice(1).join('/') || ''), query: new URLSearchParams(q || '') };
}

let lastKey = '';
async function render(keepScroll) {
  const r = parseHash();
  const view = routes[r.name] || home;
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === (TAB[r.name] || 'home')));
  // 每次換一個全新的容器，避免舊畫面的事件殘留
  const old = document.getElementById('view');
  const main = old.cloneNode(false);
  old.replaceWith(main);
  const y = window.scrollY;
  try {
    await view(main, r);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card empty" style="margin-top:20px"><b>畫面發生錯誤</b>${esc(e.message || e)}<div style="margin-top:12px"><a class="btn" href="#/home">回首頁</a></div></div>`;
  }
  const key = location.hash.split('?')[0];
  window.scrollTo(0, keepScroll && key === lastKey ? y : 0);
  lastKey = key;
}

/* ---------- Service Worker 與版本更新 ---------- */
function showUpdateBanner(reg) {
  const el = document.getElementById('banner');
  if (el.querySelector('.update')) return;
  const div = document.createElement('div');
  div.className = 'banner update';
  div.innerHTML = '<div class="grow"><b>禮勤有新版本</b><br>更新只換程式，不會影響您的資料。</div><button type="button">立即更新</button>';
  div.querySelector('button').onclick = () => { reg.waiting && reg.waiting.postMessage('SKIP_WAITING'); div.remove(); };
  el.prepend(div);
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg);
      });
    });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  } catch (e) { console.warn('Service Worker 註冊失敗', e); }
}

/* ---------- 啟動 ---------- */
async function boot() {
  try {
    await init();
  } catch (e) {
    document.getElementById('view').innerHTML = `<div class="card empty" style="margin-top:30px"><b>無法開啟資料庫</b>
      ${esc(e.message || e)}<br><br>可能是使用了「無痕模式」或瀏覽器停用了網站資料。請改用一般模式開啟。</div>`;
    return;
  }
  applyTheme();
  renderBrand();
  await render();
  window.addEventListener('hashchange', () => render());
  window.addEventListener('liqin:rerender', () => render(true));
  onChange(() => {
    applyTheme();
    renderBrand();
    const n = parseHash().name;
    if (n !== 'new' && n !== 'edit') render(true);
    reminders.schedule();
    reminders.updateBadge();
  });
  registerSW();
  reminders.start();
  dailySnapshot().catch(() => {});
  if (state.orders.length) requestPersist();
  // 跨日時更新頂部日期與首頁
  let day = new Date().getDate();
  setInterval(() => { if (new Date().getDate() !== day) { day = new Date().getDate(); renderBrand(); render(true); } }, 60000);
}

boot();
