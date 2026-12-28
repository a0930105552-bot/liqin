// 首頁：今日／明日工作統計、本月營收、近期派遣、提醒與備份提示
import { state, summarize, summarizePay, active } from '../store.js';
import { esc, money, num, dateLabel, orderList, ICONS, isStandalone, isIOS } from '../ui.js';
import { notifyPermission, requestPermission, pushAvailable } from '../reminders.js';

const L = self.LQ;

export function home(el) {
  const { orders, settings: s } = state;
  const now = new Date();
  const today = L.ymd(now);
  const tmr = L.ymd(L.addDays(now, 1));
  const week = L.ymd(L.addDays(now, 7));
  const month = today.slice(0, 7);

  const tList = orders.filter((o) => o.date === today);
  const mList = orders.filter((o) => o.date === tmr);
  const t = summarize(tList), m = summarize(mList);
  const monthOrders = orders.filter((o) => o.date.startsWith(month));
  const monthSum = summarize(monthOrders);
  const pay = summarizePay(monthOrders);
  const hasCrew = monthOrders.some((o) => (o.crew || []).length);
  const upcoming = orders.filter((o) => o.date > tmr && o.date <= week && active(o));
  const pendingCount = orders.filter((o) => o.status === 'pending' && o.date >= today).length;

  // 提示卡
  const notices = [];
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / 86400000) : null;
  if (orders.length && (days === null || days >= (Number(s.backupRemindDays) || 7))) {
    notices.push(`<a class="notice warn" href="#/settings?sec=backup">${ICONS.shield}<div class="grow"><b>建議立即備份</b><br>
      <span class="small">${days === null ? '您還沒有備份過資料' : `距離上次備份已 ${days} 天`}。資料只存在這支裝置，換機或誤刪前請先備份 JSON。</span></div></a>`);
  }
  if (s.reminderEnabled && notifyPermission() === 'default') {
    notices.push(`<div class="notice">${ICONS.bell}<div class="grow"><b>開啟派遣前一天提醒</b><br>
      <span class="small">允許通知後，${pushAvailable() ? '即使關閉禮勤，也會' : 'App 開啟時會'}在 ${esc(s.reminderTime)} 提醒明日工作。</span>
      <div style="margin-top:8px"><button class="btn btn-sm btn-primary" data-act="perm">允許通知</button></div></div></div>`);
  }
  if (!isStandalone() && !orders.length) {
    notices.push(`<a class="notice" href="#/install">${ICONS.phone}<div class="grow"><b>先加入主畫面再開始使用</b><br>
      <span class="small">${isIOS() ? 'iPhone 的 Safari 與主畫面 App 資料是分開的，請先「加入主畫面」再輸入資料。' : '加入主畫面後，可像 App 一樣離線使用。'}點此看安裝教學。</span></div></a>`);
  }

  el.innerHTML = `
    <section class="hero">
      <div class="hero-label">TODAY · 今日工作</div>
      <div class="hero-date">${esc(dateLabel(today, true))}</div>
      <div class="hero-grid">
        <div><b>${t.n}</b><span>派遣筆數</span></div>
        <div><b>${num(t.people)}</b><span>派遣人次</span></div>
        <div><b>${money(t.money)}</b><span>今日金額</span></div>
      </div>
    </section>

    ${notices.length ? `<div style="margin-top:12px">${notices.join('')}</div>` : ''}

    <div class="kpis" style="margin-top:12px">
      <a class="kpi kpi-day" href="#/calendar?mode=day&date=${tmr}">
        <span>明日工作</span>
        <div class="row"><b>${m.n}</b><em>筆 · ${num(m.people)} 人</em></div>
        <em>${money(m.money)}</em>
      </a>
      <a class="kpi accent" href="#/stats">
        <span>本月營收</span><b>${money(monthSum.money)}</b><em>${monthSum.n} 筆 · ${num(monthSum.people)} 人次</em>
      </a>
    </div>
    ${hasCrew ? `<a class="sum-bar" href="#/mine?m=${month}"><span>本月我的收入 <b>${money(pay.mine)}</b></span><span>發給別人 <b>${money(pay.payout)}</b></span></a>` : ''}
    ${pendingCount ? `<a class="sum-bar" href="#/calendar?mode=search&status=pending"><span>尚有 <b>${pendingCount}</b> 筆待確認的派遣</span><span class="gold">查看 ›</span></a>` : ''}

    <div class="section-title"><span>今日派遣</span><a href="#/new?date=${today}">＋ 新增</a></div>
    ${orderList(tList, { emptyTitle: '今日沒有派遣', emptyText: '好好休息，或預先安排明日工作。' })}

    <div class="section-title"><span>明日派遣 · ${esc(dateLabel(tmr))}</span><a href="#/new?date=${tmr}">＋ 新增</a></div>
    ${orderList(mList, { emptyTitle: '明日尚無派遣', emptyText: '' })}

    ${upcoming.length ? `<div class="section-title"><span>未來一週</span><a href="#/calendar?mode=week">週曆 ›</a></div>${orderList(upcoming, { showDate: true })}` : ''}

    ${!orders.length ? `<div class="card" style="margin-top:16px;text-align:center">
      <p style="font-family:var(--serif);font-size:18px;margin:4px 0 6px;letter-spacing:.1em">歡迎使用 禮勤</p>
      <p class="muted small" style="margin:0 0 14px">免費 · 免註冊 · 資料只存在您自己的裝置</p>
      <div class="btns"><a class="btn btn-primary" href="#/new">新增第一筆派遣</a><a class="btn" href="#/settings">設定公司名稱</a></div></div>` : ''}
  `;

  el.querySelector('[data-act=perm]')?.addEventListener('click', async () => {
    await requestPermission();
    home(el);
  });
}
