// 薪資：個人薪資紀錄（person）、我的收入與抽傭（mine）、人員名單（people）
import { state, active, isDue, summarizePay, setPaid, payAll, peopleList, renamePerson, updateSettings } from '../store.js';
import { esc, money, num, dateLabel, toast, confirmBox, promptBox, payButton, ICONS } from '../ui.js';

const L = self.LQ;
let cursor = null; // 'YYYY-MM'，兩個畫面共用
const thisMonth = () => L.ymd(new Date()).slice(0, 7);
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); return L.ymd(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const place = (o) => [o.hall || o.location, o.company].filter(Boolean).join(' · ') || '未填地點';

// 從統計頁點進來時，沿用統計頁正在看的月份
function useMonth(r) { cursor = r.query.get('m') || cursor || thisMonth(); }
const monthHead = () => `<div class="cal-head">
    <button class="icon-btn" data-mv="-1" aria-label="上個月">${ICONS.left}</button>
    <div class="cal-title">${Number(cursor.slice(0, 4))} 年 ${Number(cursor.slice(5))} 月</div>
    <button class="icon-btn" data-mv="1" aria-label="下個月">${ICONS.right}</button></div>`;
const bindMonth = (el, r) => el.querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', () => {
  // 換月份只改網址參數，返回與重新整理都會停在同一個月
  location.replace(`#/${r.name}/${encodeURIComponent(r.arg)}?m=${shiftMonth(cursor, +b.dataset.mv)}`);
}));

/* ---------- 某個人的薪資 ---------- */
export function person(el, r) {
  useMonth(r);
  const name = r.arg;
  const all = state.orders.filter((o) => active(o) && (o.crew || []).some((c) => !c.me && c.name === name));
  const list = all.filter((o) => o.date.startsWith(cursor));
  const sum = (orders) => summarizePay(orders).people.get(name) || { n: 0, pay: 0, unpaid: 0 };
  const m = sum(list), t = sum(all);
  const due = list.filter((o) => isDue(o) && o.crew.some((c) => !c.me && c.name === name && !c.paid));

  el.innerHTML = `
    <h1 class="page-title">${esc(name)}<small>薪資紀錄</small></h1>
    ${monthHead()}
    <div class="kpis">
      <div class="kpi accent"><span>本月薪資</span><b>${money(m.pay)}</b><em>${m.n} 場</em></div>
      <div class="kpi"><span>本月未發</span><b>${money(m.unpaid)}</b><em>只算已到工作日的</em></div>
      <div class="kpi"><span>累計薪資</span><b>${money(t.pay)}</b><em>${t.n} 場</em></div>
      <div class="kpi"><span>累計未發</span><b>${money(t.unpaid)}</b><em>所有月份</em></div>
    </div>
    ${due.length ? `<button class="btn btn-primary btn-block" id="all" style="margin-top:12px">本月未發 ${money(m.unpaid)} 全部標記已發</button>` : ''}
    <div class="section-title"><span>本月明細</span></div>
    <div class="card">${list.length ? list.map((o) => o.crew.map((c, i) => (c.me || c.name !== name ? '' : `<div class="pay-row">
        <a class="grow" href="#/order/${esc(o.id)}">${esc(dateLabel(o.date))}${c.job ? ` ${esc(c.job)}` : ''}<div class="small muted">${esc(place(o))}</div></a>
        <b>${money(c.pay)}</b>${payButton(c, `data-o="${esc(o.id)}" data-i="${i}"`)}</div>`)).join('')).join('') : '<div class="empty">這個月沒有薪資紀錄</div>'}</div>`;

  bindMonth(el, r);
  el.querySelector('#all')?.addEventListener('click', async () => {
    if (!(await confirmBox({ title: `已發薪資給${name}？`, message: `${due.length} 場共 ${money(m.unpaid)}，會全部標記為已發。`, ok: '標記已發' }))) return;
    await payAll(due, name);
    toast(`${name} 已發 ${money(m.unpaid)}`);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-o]');
    if (!b) return;
    await setPaid(b.dataset.o, +b.dataset.i, b.getAttribute('aria-pressed') !== 'true');
  });
}

/* ---------- 我的收入與抽傭 ---------- */
export function mine(el, r) {
  useMonth(r);
  const list = state.orders.filter((o) => active(o) && o.date.startsWith(cursor));
  const s = summarizePay(list);
  const filled = list.filter((o) => (o.crew || []).length);
  const empty = list.filter((o) => L.split(o).pending);
  el.innerHTML = `
    <h1 class="page-title">我的收入<small>薪資與抽傭</small></h1>
    ${monthHead()}
    <div class="kpis">
      <div class="kpi accent"><span>我的收入</span><b>${money(s.mine)}</b><em>薪資＋抽傭</em></div>
      <div class="kpi"><span>發給別人</span><b>${money(s.payout)}</b><em>未發 ${money(s.unpaid)}</em></div>
      <div class="kpi"><span>我的薪資</span><b>${money(s.wage)}</b><em>自己出勤</em></div>
      <div class="kpi"><span>抽傭</span><b>${money(s.commission)}</b><em>總額減去所有薪資</em></div>
    </div>
    <div class="section-title"><span>每場紀錄</span></div>
    <div class="card" style="padding:6px 12px">${filled.length ? `<table class="table"><thead><tr><th>派遣</th><th class="num">我的薪資</th><th class="num">抽傭</th></tr></thead><tbody>
      ${filled.map((o) => { const x = L.split(o); const job = o.crew.filter((c) => c.me && c.job).map((c) => c.job).join('、'); return `<tr data-href="#/order/${esc(o.id)}"><td>${esc(dateLabel(o.date))}${job ? ` ${esc(job)}` : ''}<div class="small muted">${esc(place(o))}</div></td><td class="num">${money(x.wage)}</td><td class="num ${x.commission < 0 ? 'neg' : ''}">${money(x.commission)}</td></tr>`; }).join('')}
      </tbody></table>` : '<div class="empty">這個月還沒有填人員的派遣</div>'}</div>
    ${empty.length ? `<div class="section-title"><span>人員還沒填完</span></div>
      <div class="card" style="padding:6px 12px"><table class="table"><tbody>
      ${empty.map((o) => { const x = L.split(o); return `<tr data-href="#/edit/${esc(o.id)}"><td>${esc(dateLabel(o.date))}<div class="small muted">${esc(place(o))}</div></td><td class="num">${x.openHeads ? `差 ${num(x.openHeads)} 人` : '未填'}</td><td class="num">${money(x.open)}</td></tr>`; }).join('')}
      </tbody></table></div>` : ''}`;
  bindMonth(el, r);
  el.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr) location.hash = tr.dataset.href; });
}

/* ---------- 人員名單 ---------- */
export function people(el) {
  const list = peopleList();
  el.innerHTML = `
    <h1 class="page-title">人員名單<small>${list.length} 人</small></h1>
    <button class="btn btn-primary btn-block" data-act="add">＋ 新增人員</button>
    <div class="list" style="margin-top:12px">
      ${list.map((p, i) => `<div class="li" data-i="${i}"><a class="li-main" href="#/person/${encodeURIComponent(p.name)}"><b>${esc(p.name)}</b><small>${p.n} 場 · 看薪資 ›</small></a>
        <input class="input" type="number" inputmode="numeric" min="0" style="width:96px" placeholder="薪資" aria-label="${esc(p.name)}的平常薪資" value="${esc(p.pay)}">
        <button class="icon-btn" data-act="rename" aria-label="改名">${ICONS.edit}</button>
        <button class="icon-btn" data-act="del" aria-label="從名單移除" ${p.listed ? '' : 'disabled style="opacity:.3"'}>${ICONS.trash}</button></div>`).join('')
        || '<div class="empty">還沒有人員。新增後，填派遣單時點名字就能加入。</div>'}
    </div>
    <p class="muted small" style="margin:12px 6px">右邊的金額是平常發的薪資。填派遣單時，會先帶入這個人上次做同樣工作的金額，沒有紀錄才用這裡的金額，每場都能單獨修改。</p>`;

  const saved = () => state.settings.people || [];
  el.addEventListener('change', async (e) => {
    const row = e.target.closest('[data-i]');
    if (!row) return;
    const { name } = list[+row.dataset.i];
    const pay = e.target.value === '' ? '' : Math.max(0, Math.round(Number(e.target.value) || 0));
    await updateSettings({ people: [...saved().filter((p) => p.name !== name), { name, pay }] });
    toast(`已更新${name}的平常薪資`);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'add') {
      const name = (await promptBox({ title: '新增人員', placeholder: '姓名' }) || '').trim().slice(0, 30);
      if (!name) return;
      if (list.some((p) => p.name === name)) { toast(`「${name}」已經在名單裡`); return; }
      await updateSettings({ people: [...saved(), { name, pay: state.settings.defaultPay ?? '' }] });
      toast(`已新增${name}`);
      return;
    }
    const { name } = list[+b.closest('[data-i]').dataset.i];
    if (b.dataset.act === 'rename') {
      const to = (await promptBox({ title: `修改「${name}」的名字`, message: '過去的薪資紀錄會一起改名。', placeholder: '新名字' }) || '').trim().slice(0, 30);
      if (!to || to === name) return;
      if (list.some((p) => p.name === to)) { toast(`「${to}」已經在名單裡，請用不同的名字`); return; }
      await renamePerson(name, to);
      toast(`已改名為${to}`);
    } else if (await confirmBox({ title: `從名單移除「${name}」？`, message: '過去的薪資紀錄會保留。', ok: '移除', danger: true })) {
      await updateSettings({ people: saved().filter((p) => p.name !== name) });
      toast(`已移除${name}`);
    }
  });
}
