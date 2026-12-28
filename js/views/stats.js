// 統計：每月營收、12 個月趨勢、狀態分布、禮儀公司合作紀錄
import { state, summarize, summarizePay, active } from '../store.js';
import { esc, money, num, ICONS, orderList, download, stamp, toast } from '../ui.js';
import { xlsxBlob, workbook, orderRows } from '../export.js';

const L = self.LQ;
let cursor = null; // 'YYYY-MM'
let scope = 'month'; // 禮儀公司統計範圍：month | year | all

const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${L.pad(d.getMonth() + 1)}`; };

export function stats(el) {
  if (!cursor) cursor = L.ymd(new Date()).slice(0, 7);
  const [cy, cm] = cursor.split('-').map(Number);
  const orders = state.orders;
  const inMonth = orders.filter((o) => o.date.startsWith(cursor));
  const s = summarize(inMonth);
  const prev = summarize(orders.filter((o) => o.date.startsWith(shiftMonth(cursor, -1))));
  const doneMoney = inMonth.filter((o) => o.status === 'done').reduce((a, o) => a + o.total, 0);
  const year = summarize(orders.filter((o) => o.date.startsWith(String(cy))));
  const avg = s.people ? Math.round(s.money / s.people) : 0;
  const diff = prev.money ? Math.round(((s.money - prev.money) / prev.money) * 100) : null;

  const pay = summarizePay(inMonth);

  // 12 個月趨勢
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(cursor, i - 11));
  const vals = months.map((k) => summarize(orders.filter((o) => o.date.startsWith(k))).money);
  const max = Math.max(...vals, 1);
  const W = 360, H = 170, pad = 22, bw = (W - 8) / 12;
  const chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 12 個月營收">
    ${months.map((k, i) => {
      const h = Math.max(vals[i] ? 3 : 0, (vals[i] / max) * (H - pad - 26));
      const x = 4 + i * bw + bw * 0.18, y = H - pad - h;
      return `<rect class="bar ${k === cursor ? 'on' : ''}" data-m="${k}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="3"/>
        <text x="${(x + bw * 0.32).toFixed(1)}" y="${H - 6}" text-anchor="middle">${Number(k.slice(5))}月</text>
        ${k === cursor && vals[i] ? `<text class="val" x="${(x + bw * 0.32).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle">${vals[i] >= 10000 ? (vals[i] / 10000).toFixed(1) + '萬' : num(vals[i])}</text>` : ''}`;
    }).join('')}</svg>`;

  // 狀態分布
  const stCount = Object.keys(L.STATUS).map((k) => [k, inMonth.filter((o) => o.status === k).length]);
  const stMax = Math.max(1, ...stCount.map((x) => x[1]));

  // 禮儀公司
  const scoped = scope === 'month' ? inMonth : scope === 'year' ? orders.filter((o) => o.date.startsWith(String(cy))) : orders;
  const cmap = new Map();
  scoped.filter(active).forEach((o) => {
    const k = o.company || '（未填）';
    const r = cmap.get(k) || { n: 0, people: 0, money: 0, last: '' };
    r.n++; r.people += o.headcount; r.money += o.total; if (o.date > r.last) r.last = o.date;
    cmap.set(k, r);
  });
  const persons = [...summarizePay(scoped).people.entries()].sort((a, b) => b[1].pay - a[1].pay);
  const companies = [...cmap.entries()].sort((a, b) => b[1].money - a[1].money);

  el.innerHTML = `
    <div class="cal-head">
      <button class="icon-btn" data-mv="-1" aria-label="上個月">${ICONS.left}</button>
      <div class="cal-title">${cy} 年 ${cm} 月</div>
      <button class="icon-btn" data-mv="1" aria-label="下個月">${ICONS.right}</button>
    </div>
    <div class="kpis">
      <div class="kpi accent"><span>本月營收</span><b>${money(s.money)}</b><em>${diff === null ? '上月無資料' : `較上月 ${diff >= 0 ? '+' : ''}${diff}%`}</em></div>
      <div class="kpi"><span>有效訂單</span><b>${s.n} 筆</b><em>取消 ${inMonth.length - s.n} 筆</em></div>
      <div class="kpi"><span>派遣人次</span><b>${num(s.people)}</b><em>平均每人 ${money(avg)}</em></div>
      <div class="kpi"><span>已完成金額</span><b>${money(doneMoney)}</b><em>未完成 ${money(s.money - doneMoney)}</em></div>
    </div>

    <div class="section-title"><span>本月營收分配</span><a href="#/mine?m=${cursor}">每場明細 ›</a></div>
    <div class="split">
      <div><span>發給別人</span><b>${money(pay.payout)}</b></div>
      ${pay.unpaid ? `<div><span>　其中還沒發</span><b>${money(pay.unpaid)}</b></div>` : ''}
      <div><span>我的薪資</span><b>${money(pay.wage)}</b></div>
      <div><span>抽傭</span><b class="${pay.commission < 0 ? 'neg' : ''}">${money(pay.commission)}</b></div>
      <div class="mine"><span>我的收入（薪資＋抽傭）</span><b class="${pay.mine < 0 ? 'neg' : ''}">${money(pay.mine)}</b></div>
      ${pay.openOrders ? `<p>有 ${pay.openOrders} 筆還沒填完人員，${money(pay.open)} 先不計入你的收入。</p>` : ''}
    </div>

    <div class="section-title"><span>近 12 個月營收</span><span>${cy} 年累計 ${money(year.money)}</span></div>
    <div class="card">${chart}</div>

    <div class="section-title"><span>本月訂單狀態</span></div>
    <div class="card">${stCount.map(([k, n]) => `<div class="bar-row"><span>${L.STATUS[k]}</span><div class="bar-track"><div class="bar-fill" style="width:${(n / stMax) * 100}%"></div></div><span style="width:34px;text-align:right">${n}</span></div>`).join('')}</div>

    <div class="section-title"><span>人員薪資與合作紀錄</span><a href="#/people">人員名單 ›</a></div>
    <div class="seg" id="scope">${[['month', '本月'], ['year', cy + ' 年'], ['all', '全部']].map(([k, v]) => `<button type="button" data-sc="${k}" class="${scope === k ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="card" style="margin-top:10px;padding:6px 12px">
      ${persons.length ? `<table class="table"><thead><tr><th>人員</th><th class="num">場次</th><th class="num">薪資</th><th class="num">未發</th></tr></thead><tbody>
        ${persons.map(([k, p]) => `<tr data-href="#/person/${encodeURIComponent(k)}?m=${cursor}"><td>${esc(k)}</td><td class="num">${p.n}</td><td class="num">${money(p.pay)}</td><td class="num">${p.unpaid ? money(p.unpaid) : '—'}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">此期間沒有薪資紀錄</div>'}
    </div>
    <div class="card" style="margin-top:10px;padding:6px 12px">
      ${companies.length ? `<table class="table"><thead><tr><th>禮儀公司</th><th class="num">次數</th><th class="num">人次</th><th class="num">金額</th></tr></thead><tbody>
        ${companies.map(([k, r]) => `<tr data-href="#/company/${encodeURIComponent(k === '（未填）' ? '' : k)}"><td>${esc(k)}<div class="small muted">最近 ${esc(r.last)}</div></td><td class="num">${r.n}</td><td class="num">${num(r.people)}</td><td class="num">${money(r.money)}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">此期間沒有合作紀錄</div>'}
    </div>

    <div class="btns" style="margin-top:16px">
      <button class="btn" id="xm">${ICONS.download}匯出本月 Excel</button>
      <button class="btn" id="xa">${ICONS.download}匯出全部 Excel</button>
    </div>`;

  el.querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', () => { cursor = shiftMonth(cursor, +b.dataset.mv); stats(el); }));
  el.querySelector('.chart').addEventListener('click', (e) => { const m = e.target.closest('[data-m]'); if (m) { cursor = m.dataset.m; stats(el); } });
  el.querySelector('#scope').addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (b) { scope = b.dataset.sc; stats(el); } });
  el.querySelectorAll('tbody').forEach((b) => b.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr) location.hash = tr.dataset.href; }));
  el.querySelector('#xm').addEventListener('click', () => { download(xlsxBlob(workbook(inMonth, state.settings)), `禮勤_${cursor}_月報.xlsx`); toast('已匯出本月 Excel'); });
  el.querySelector('#xa').addEventListener('click', () => { download(xlsxBlob(workbook(orders, state.settings)), `禮勤_全部訂單_${stamp()}.xlsx`); toast('已匯出全部 Excel'); });
}

/* ---------- 單一禮儀公司 ---------- */
export function company(el, r) {
  const name = r.arg;
  const list = state.orders.filter((o) => (o.company || '') === name).slice().reverse();
  const s = summarize(list);
  const first = list.length ? list[list.length - 1].date : '';
  const avgPrice = s.people ? Math.round(s.money / s.people) : 0;
  el.innerHTML = `
    <h1 class="page-title">${esc(name || '（未填禮儀公司）')}<small>合作紀錄</small></h1>
    <div class="kpis">
      <div class="kpi accent"><span>合作總金額</span><b>${money(s.money)}</b><em>不含取消</em></div>
      <div class="kpi"><span>合作次數</span><b>${s.n} 次</b><em>${first ? '首次 ' + esc(first) : ''}</em></div>
      <div class="kpi"><span>派遣人次</span><b>${num(s.people)}</b><em>平均每人 ${money(avgPrice)}</em></div>
      <div class="kpi"><span>取消</span><b>${list.length - s.n} 筆</b><em>&nbsp;</em></div>
    </div>
    <div class="btns" style="margin-top:12px">
      <a class="btn btn-primary" href="#/new?company=${encodeURIComponent(name)}">＋ 新增派遣</a>
      <button class="btn" id="x">${ICONS.download}匯出此公司 Excel</button>
    </div>
    <div class="section-title"><span>歷史派遣（新到舊）</span></div>
    ${orderList(list, { showDate: true, emptyTitle: '沒有紀錄' })}`;
  el.querySelector('#x').addEventListener('click', () => {
    download(xlsxBlob([{ name: '合作紀錄', rows: orderRows(list.slice().reverse(), state.settings) }]), `禮勤_${(name || '未填').slice(0, 20)}_合作紀錄.xlsx`);
    toast('已匯出');
  });
}
