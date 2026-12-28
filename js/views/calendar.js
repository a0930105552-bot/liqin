// 行事曆：月曆、週曆、日曆、紀錄查詢
import { state, summarize } from '../store.js';
import { esc, money, num, dateLabel, orderList, ICONS, WD, download, stamp, toast } from '../ui.js';
import { xlsxBlob, csvBlob, orderRows } from '../export.js';

const L = self.LQ;
const ui = { mode: 'month', date: null, q: '', status: '', from: '', to: '', company: '' };

export function calendar(el, r) {
  if (r.query.get('mode')) ui.mode = r.query.get('mode');
  if (r.query.get('date')) ui.date = r.query.get('date');
  if (r.query.get('status') !== null) ui.status = r.query.get('status') || '';
  if (!ui.date) ui.date = L.ymd(new Date());
  if (r.query.toString()) history.replaceState(null, '', '#/calendar'); // 參數只用一次

  const modes = [['month', '月'], ['week', '週'], ['day', '日'], ['search', '查詢']];
  el.innerHTML = `
    <div class="seg" id="modes" style="margin-top:8px">${modes.map(([k, v]) => `<button type="button" data-mode="${k}" class="${ui.mode === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div id="body"></div>`;
  el.querySelector('#modes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (b) { ui.mode = b.dataset.mode; calendar(el, { query: new URLSearchParams() }); }
  });
  const body = el.querySelector('#body');
  const rerender = () => calendar(el, { query: new URLSearchParams() });
  ({ month, week, day, search }[ui.mode] || month)(body, rerender);
}

function nav(title, onPrev, onNext, onToday) {
  const div = document.createElement('div');
  div.className = 'cal-head';
  div.innerHTML = `<button class="icon-btn" data-n="prev" aria-label="上一頁">${ICONS.left}</button>
    <div class="cal-title">${esc(title)}</div>
    <button class="btn btn-sm" data-n="today">今天</button>
    <button class="icon-btn" data-n="next" aria-label="下一頁">${ICONS.right}</button>`;
  div.addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    ({ prev: onPrev, next: onNext, today: onToday })[b.dataset.n]();
  });
  return div;
}

function swipe(el, onLeft, onRight) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? onLeft : onRight)();
    x0 = null;
  }, { passive: true });
}

const byDate = () => {
  const m = new Map();
  state.orders.forEach((o) => { if (!m.has(o.date)) m.set(o.date, []); m.get(o.date).push(o); });
  return m;
};

function dayList(date) {
  const list = state.orders.filter((o) => o.date === date);
  const s = summarize(list);
  return `<div class="section-title"><span>${esc(dateLabel(date, true))}</span><a href="#/new?date=${date}">＋ 新增此日</a></div>
    ${list.length ? `<div class="sum-bar"><span>${s.n} 筆</span><span>${num(s.people)} 人次</span><span>金額 <b>${money(s.money)}</b></span></div>` : ''}
    ${orderList(list, { emptyTitle: '此日沒有派遣', emptyText: '點右上「新增此日」建立派遣。' })}`;
}

/* ---------- 月曆 ---------- */
function month(body, rerender) {
  const sel = L.parseYMD(ui.date);
  const y = sel.getFullYear(), m = sel.getMonth();
  const first = new Date(y, m, 1);
  const start = L.addDays(first, -first.getDay());
  const today = L.ymd(new Date());
  const map = byDate();
  const monthSum = summarize(state.orders.filter((o) => o.date.startsWith(`${y}-${L.pad(m + 1)}`)));
  const go = (dm) => { const d = new Date(y, m + dm, 1); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); ui.date = L.ymd(new Date(d.getFullYear(), d.getMonth(), Math.min(sel.getDate(), last))); rerender(); };

  body.innerHTML = '';
  body.appendChild(nav(`${y} 年 ${m + 1} 月`, () => go(-1), () => go(1), () => { ui.date = today; rerender(); }));
  const wrap = document.createElement('div');
  let cells = WD.split('').map((w) => `<div class="cal-wd">${w}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = L.addDays(start, i);
    const k = L.ymd(d);
    const list = (map.get(k) || []).filter((o) => o.status !== 'cancelled');
    const people = list.reduce((a, o) => a + o.headcount, 0);
    cells += `<button type="button" class="cal-cell ${d.getMonth() !== m ? 'out' : ''} ${k === today ? 'today' : ''} ${k === ui.date ? 'sel' : ''}" data-d="${k}" aria-label="${k} ${list.length} 筆">
      <span class="cal-n">${d.getDate()}</span>
      ${list.length ? `<span class="cal-badge">${list.length}筆</span><span class="cal-people">${people}人</span>` : ''}</button>`;
  }
  wrap.innerHTML = `<div class="cal-grid">${cells}</div>
    <div class="sum-bar"><span>本月 ${monthSum.n} 筆</span><span>${num(monthSum.people)} 人次</span><span>營收 <b>${money(monthSum.money)}</b></span></div>
    <div id="dl">${dayList(ui.date)}</div>`;
  body.appendChild(wrap);
  wrap.querySelector('.cal-grid').addEventListener('click', (e) => {
    const c = e.target.closest('[data-d]');
    if (!c) return;
    if (c.dataset.d === ui.date) { ui.mode = 'day'; rerender(); return; }
    const inMonth = L.parseYMD(c.dataset.d).getMonth() === m;
    ui.date = c.dataset.d;
    if (!inMonth) return rerender();
    wrap.querySelectorAll('.cal-cell.sel').forEach((x) => x.classList.remove('sel'));
    c.classList.add('sel');
    wrap.querySelector('#dl').innerHTML = dayList(ui.date);
  });
  swipe(wrap.querySelector('.cal-grid'), () => go(1), () => go(-1));
}

/* ---------- 週曆 ---------- */
function week(body, rerender) {
  const sel = L.parseYMD(ui.date);
  const start = L.addDays(sel, -sel.getDay());
  const end = L.addDays(start, 6);
  const today = L.ymd(new Date());
  const map = byDate();
  const all = [];
  for (let i = 0; i < 7; i++) all.push(...(map.get(L.ymd(L.addDays(start, i))) || []));
  const sum = summarize(all);
  const go = (n) => { ui.date = L.ymd(L.addDays(sel, n)); rerender(); };

  body.innerHTML = '';
  body.appendChild(nav(`${start.getMonth() + 1}/${start.getDate()} – ${end.getMonth() + 1}/${end.getDate()}`, () => go(-7), () => go(7), () => { ui.date = today; rerender(); }));
  const wrap = document.createElement('div');
  let html = `<div class="sum-bar"><span>本週 ${sum.n} 筆</span><span>${num(sum.people)} 人次</span><span>金額 <b>${money(sum.money)}</b></span></div>`;
  for (let i = 0; i < 7; i++) {
    const d = L.addDays(start, i), k = L.ymd(d);
    const list = map.get(k) || [];
    const s = summarize(list);
    html += `<div class="week-day"><div class="week-day-head ${k === today ? 'today' : ''}">
      <a href="#/calendar?mode=day&date=${k}"><b>${d.getMonth() + 1}/${d.getDate()} 週${WD[d.getDay()]}</b>${k === today ? ' <span class="chip chip-pending">今天</span>' : ''}</a>
      <span class="small muted">${list.length ? `${s.n} 筆 · ${s.people} 人 · ${money(s.money)}` : `<a class="gold" href="#/new?date=${k}">＋ 新增</a>`}</span></div>
      ${list.length ? orderList(list) : ''}</div>`;
  }
  wrap.innerHTML = html;
  body.appendChild(wrap);
  swipe(wrap, () => go(7), () => go(-7));
}

/* ---------- 日曆 ---------- */
function day(body, rerender) {
  const sel = L.parseYMD(ui.date);
  const go = (n) => { ui.date = L.ymd(L.addDays(sel, n)); rerender(); };
  body.innerHTML = '';
  body.appendChild(nav(dateLabel(ui.date, true), () => go(-1), () => go(1), () => { ui.date = L.ymd(new Date()); rerender(); }));
  const wrap = document.createElement('div');
  wrap.innerHTML = dayList(ui.date);
  body.appendChild(wrap);
  swipe(wrap, () => go(1), () => go(-1));
}

/* ---------- 查詢 ---------- */
function search(body) {
  const companies = [...new Set(state.orders.map((o) => o.company).filter(Boolean))].sort();
  body.innerHTML = `
    <div class="field searchbox" style="margin-top:12px">${ICONS.search}
      <input class="input" id="q" type="search" placeholder="搜尋地點、禮廳、禮儀公司、備註…" value="${esc(ui.q)}"></div>
    <div class="filters">
      <select class="input" id="st"><option value="">全部狀態</option>${Object.entries(L.STATUS).map(([k, v]) => `<option value="${k}" ${ui.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select class="input" id="co"><option value="">全部禮儀公司</option>${companies.map((c) => `<option ${ui.company === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <input class="input" id="from" type="date" value="${esc(ui.from)}" aria-label="起始日期">
      <input class="input" id="to" type="date" value="${esc(ui.to)}" aria-label="結束日期">
    </div>
    <div id="res"></div>`;
  const res = body.querySelector('#res');
  let current = [];
  const update = () => {
    ui.q = body.querySelector('#q').value.trim();
    ui.status = body.querySelector('#st').value;
    ui.company = body.querySelector('#co').value;
    ui.from = body.querySelector('#from').value;
    ui.to = body.querySelector('#to').value;
    const words = ui.q.toLowerCase().split(/\s+/).filter(Boolean);
    current = state.orders.filter((o) => {
      if (ui.status && o.status !== ui.status) return false;
      if (ui.company && o.company !== ui.company) return false;
      if (ui.from && o.date < ui.from) return false;
      if (ui.to && o.date > ui.to) return false;
      if (!words.length) return true;
      const hay = [o.location, o.hall, o.company, o.note, o.date, ...(o.crew || []).flatMap((c) => [c.me ? '我自己' : c.name, c.job]), ...Object.values(o.custom || {})].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice().reverse();
    const s = summarize(current);
    res.innerHTML = `<div class="sum-bar"><span>共 ${current.length} 筆</span><span>${num(s.people)} 人次</span><span>金額 <b>${money(s.money)}</b></span></div>
      ${current.length ? `<div class="btns" style="margin-bottom:12px"><button class="btn btn-sm" data-x="xlsx">${ICONS.download}匯出 Excel</button><button class="btn btn-sm" data-x="csv">${ICONS.download}匯出 CSV</button></div>` : ''}
      ${orderList(current.slice(0, 300), { showDate: true, emptyTitle: '查無符合的紀錄', emptyText: '試試其他關鍵字或條件。' })}
      ${current.length > 300 ? '<p class="muted small" style="text-align:center">僅顯示最新 300 筆，完整結果請匯出。</p>' : ''}`;
  };
  body.addEventListener('input', update);
  body.addEventListener('change', update);
  res.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const list = current.slice().reverse();
    if (b.dataset.x === 'xlsx') download(xlsxBlob([{ name: '查詢結果', rows: orderRows(list, state.settings) }]), `禮勤_查詢結果_${stamp()}.xlsx`);
    else download(csvBlob(orderRows(list, state.settings)), `禮勤_查詢結果_${stamp()}.csv`);
    toast('已匯出 ' + list.length + ' 筆');
  });
  update();
}
