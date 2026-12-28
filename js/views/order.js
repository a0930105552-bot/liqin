// 訂單：新增／修改表單、明細
import { state, saveOrder, removeOrder, putRawOrder, uniqueValues, rememberPeople, peopleList, lastPay, jobList, setPaid } from '../store.js';
import { esc, money, num, dateLabel, statusChip, payButton, toast, confirmBox, download, ICONS, timeRange } from '../ui.js';
import { icsBlob } from '../export.js';

const L = self.LQ;

/* ================= 表單 ================= */
export function orderForm(el, r) {
  const s = state.settings;
  const editing = r.name === 'edit';
  const orig = editing ? state.orders.find((o) => o.id === r.arg) : null;
  if (editing && !orig) { el.innerHTML = notFound(); return; }

  const copyId = r.query.get('copy');
  const copySrc = copyId ? state.orders.find((o) => o.id === copyId) : null;
  let o;
  if (orig) o = { ...orig, custom: { ...orig.custom } };
  else if (copySrc) o = { ...copySrc, crew: (copySrc.crew || []).map((c) => ({ ...c, paid: false, paidAt: undefined })), id: undefined, status: 'pending', remind: true, custom: { ...copySrc.custom }, date: r.query.get('date') || copySrc.date };
  else o = { company: r.query.get('company') || '', date: r.query.get('date') || L.ymd(new Date()), startTime: s.defaultStart, endTime: s.defaultEnd, headcount: 1, total: '', status: 'pending', remind: true, custom: {} };

  // 自動儲存的草稿（意外關閉或切換頁面時不會遺失）
  const draftKey = 'liqin-draft-' + (orig ? orig.id : 'new');
  let restored = false;
  if (!copySrc && !r.query.get('company')) {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (d && d.data && (!orig || d.savedAt > (orig.updatedAt || 0))) { o = { ...o, ...d.data, custom: { ...o.custom, ...d.data.custom } }; restored = true; }
    } catch { /* 忽略損壞的草稿 */ }
  }

  const datalist = (id, key) => `<datalist id="${id}">${uniqueValues(key).slice(0, 80).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const cfs = s.customFields || [];
  const crew = (o.crew || []).map((c) => ({ ...c })); // 表單中的人員，隨輸入即時更新
  const people = peopleList();

  el.innerHTML = `
    <h1 class="page-title">${editing ? '修改派遣' : copySrc ? '複製派遣' : '新增派遣'}<small>${editing ? '' : '自動保存草稿'}</small></h1>
    <form class="form card" id="f" novalidate autocomplete="off">
      <div class="field"><label for="date">派遣日期<span class="req">*</span></label>
        <input type="date" id="date" name="date" required value="${esc(o.date)}"></div>
      <div class="grid2">
        <div class="field"><label for="st">開始時間</label><input type="time" id="st" name="startTime" value="${esc(o.startTime || '')}"></div>
        <div class="field"><label for="et">結束時間</label><input type="time" id="et" name="endTime" value="${esc(o.endTime || '')}"></div>
      </div>
      <div class="field ${s.showLocation ? '' : 'hidden'}"><label for="loc">工作地點</label>
        <input id="loc" name="location" list="dl-loc" placeholder="例：台北市第二殯儀館" value="${esc(o.location || '')}">${datalist('dl-loc', 'location')}</div>
      <div class="field ${s.showHall ? '' : 'hidden'}"><label for="hall">禮廳名稱</label>
        <input id="hall" name="hall" list="dl-hall" placeholder="例：景行廳" value="${esc(o.hall || '')}">${datalist('dl-hall', 'hall')}</div>
      <div class="field"><label for="co">禮儀公司名稱</label>
        <input id="co" name="company" list="dl-co" placeholder="例：○○禮儀" value="${esc(o.company || '')}">${datalist('dl-co', 'company')}</div>
      <div class="grid2">
        <div class="field"><label for="hc">派遣人數</label>
          <div class="stepper"><button type="button" data-step="-1" aria-label="減少">−</button>
          <input type="number" id="hc" name="headcount" inputmode="numeric" min="0" step="1" value="${esc(o.headcount ?? 0)}">
          <button type="button" data-step="1" aria-label="增加">＋</button></div></div>
        <div class="field"><label for="tt">公司給的總額（元）</label>
          <input type="number" id="tt" name="total" inputmode="numeric" min="0" step="1" placeholder="例：6000" value="${esc(L.calcTotal(o) || '')}"></div>
      </div>
      <div class="field"><span class="field-label">每個人的工作與薪資</span>
        <datalist id="dl-crew">${people.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
        <div id="crew"></div>
        <div class="crew-add" id="crewAdd"></div>
        <div class="split" id="split"></div></div>
      <div class="field"><span class="field-label">訂單狀態</span>
        <div class="seg">${Object.entries(L.STATUS).map(([k, v]) => `<label><input type="radio" name="status" value="${k}" ${o.status === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div>
      ${cfs.map((f) => `<div class="field"><label for="cf-${esc(f.id)}">${esc(f.label)}</label>
        <input id="cf-${esc(f.id)}" name="cf:${esc(f.id)}" type="${f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} value="${esc((o.custom || {})[f.id] ?? '')}"></div>`).join('')}
      <div class="field ${s.showNote ? '' : 'hidden'}"><label for="note">備註</label>
        <textarea id="note" name="note" placeholder="服裝、集合地點、聯絡人、注意事項…">${esc(o.note || '')}</textarea></div>
      <div class="li" style="padding:4px 0;border:0;min-height:0">
        <div class="li-main"><b>前一天提醒</b><small>${s.reminderEnabled ? `提前 ${s.reminderDaysBefore} 天 ${esc(s.reminderTime)} 提醒` : '提醒總開關已關閉（可至設定開啟）'}</small></div>
        <label class="switch"><input type="checkbox" name="remind" ${o.remind !== false ? 'checked' : ''}><i></i></label>
      </div>
    </form>
    <div class="draft-note" id="draftNote">${restored ? '已還原上次未儲存的草稿' : ''}</div>
    <div class="form-actions">
      <button type="button" class="btn" id="cancel">取消</button>
      <button type="button" class="btn btn-primary" id="save">儲存</button>
    </div>`;

  const f = el.querySelector('#f');
  const collect = () => {
    const fd = new FormData(f);
    const data = { id: orig ? orig.id : undefined, custom: { ...(o.custom || {}) } };
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('cf:')) data.custom[k.slice(3)] = v;
      else data[k] = v;
    }
    data.remind = f.remind.checked;
    data.crew = crew.map(({ auto, ...c }) => c);
    data.unitPrice = 0; // 總額改為直接填寫，不再用單價換算
    return data;
  };
  const updateTotal = () => {
    const d = collect();
    el.querySelector('#split').innerHTML = crew.length ? splitRows(d) : '<p class="muted small" style="margin:0">加入每個人，選工作內容、填各自的薪資，禮勤會自動算出你的抽傭。</p>';
  };

  /* ---- 人員與薪資 ---- */
  const crewBox = el.querySelector('#crew');
  const jobs = jobList();
  // 自動帶入薪資：這個人上次做同樣工作的金額 → 名單上的平常薪資 → 設定的預設值
  const defaultPay = (c) => {
    const last = lastPay({ me: c.me, name: (c.name || '').trim() }, c.job);
    if (last !== '' || c.me) return last;
    const p = people.find((x) => x.name === (c.name || '').trim());
    return p && p.pay !== '' ? p.pay : (s.defaultPay ?? '');
  };
  const isOther = (job) => !!job && (job === '其他' || !jobs.includes(job));
  // 人員比派遣人數多時，人數自動跟著增加
  const syncHeads = () => { const n = L.headsOf(crew); if (n > (parseInt(f.headcount.value, 10) || 0)) f.headcount.value = n; };
  const renderCrew = () => {
    crewBox.innerHTML = crew.map((c, i) => `<div class="crew-row" data-i="${i}">
      ${c.me ? '<span class="crew-me">我自己</span>' : `<input data-k="name" list="dl-crew" placeholder="姓名" maxlength="30" aria-label="姓名" value="${esc(c.name || '')}">`}
      <select data-k="job" aria-label="工作內容"><option value="">工作內容</option>${jobs.map((j) => `<option ${(isOther(c.job) ? '其他' : c.job) === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}</select>
      <button type="button" class="icon-btn" data-rm aria-label="移除這一列">✕</button>
      ${isOther(c.job) ? `<input data-k="other" placeholder="什麼工作？" maxlength="20" aria-label="其他工作內容" value="${esc(c.job === '其他' ? '' : c.job)}">` : '<span class="crew-label">薪資</span>'}
      <input data-k="pay" type="number" inputmode="numeric" min="0" step="1" placeholder="薪資" aria-label="薪資" value="${esc(c.pay ?? '')}"></div>`).join('');
    const used = new Set(crew.map((c) => c.name));
    el.querySelector('#crewAdd').innerHTML = `<button type="button" class="btn btn-sm" data-add="new">＋ 新增人員</button>
      <button type="button" class="btn btn-sm" data-add="me">＋ 我自己</button>
      ${people.filter((p) => !used.has(p.name)).slice(0, 8).map((p) => `<button type="button" class="btn btn-sm btn-ghost" data-add="p" data-name="${esc(p.name)}">＋ ${esc(p.name)}</button>`).join('')}`;
  };
  crewBox.addEventListener('input', (e) => {
    const c = crew[+e.target.closest('.crew-row').dataset.i];
    const k = e.target.dataset.k;
    if (k === 'other') c.job = e.target.value.trim() || '其他';
    else if (k !== 'job') c[k] = e.target.value; // 工作內容在 change 處理
    if (k === 'pay') c.auto = false;
  });
  const fillPay = (c) => { if (c.auto || c.pay === '' || c.pay == null) { c.pay = defaultPay(c); c.auto = true; } };
  // 選了人或工作內容後，自動帶入薪資；自己輸入過的金額不會被蓋掉
  crewBox.addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (k !== 'name' && k !== 'job') return;
    const row = e.target.closest('.crew-row');
    const c = crew[+row.dataset.i];
    if (k === 'job') c.job = e.target.value;
    fillPay(c);
    row.querySelector('[data-k=pay]').value = c.pay;
    if (k === 'job') {
      const i = row.dataset.i;
      renderCrew();
      if (c.job === '其他') crewBox.querySelector(`[data-i="${i}"] [data-k=other]`).focus();
    }
    syncHeads();
  });
  crewBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    crew.splice(+b.closest('.crew-row').dataset.i, 1);
    renderCrew(); updateTotal(); saveDraft();
  });
  el.querySelector('#crewAdd').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    const kind = b.dataset.add;
    const c = kind === 'me' ? { me: true, name: '我', job: '', pay: '' } : { name: kind === 'p' ? b.dataset.name : '', job: '', pay: '' };
    if (kind !== 'new') fillPay(c);
    crew.push(c);
    syncHeads(); renderCrew(); updateTotal(); saveDraft();
    if (kind === 'new') crewBox.lastElementChild.querySelector('input').focus();
  });
  let dirty = false, timer;
  const saveDraft = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), data: collect() })); el.querySelector('#draftNote').textContent = '草稿已自動保存'; } catch { /* 空間不足時略過 */ }
    }, 400);
  };
  renderCrew();
  updateTotal();
  f.addEventListener('input', () => { updateTotal(); saveDraft(); });
  f.addEventListener('change', () => { updateTotal(); saveDraft(); });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const inp = f.headcount;
    inp.value = Math.max(0, (parseInt(inp.value, 10) || 0) + Number(b.dataset.step));
    updateTotal(); saveDraft();
  });

  el.querySelector('#save').addEventListener('click', async () => {
    const d = collect();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) { toast('請選擇派遣日期'); f.date.focus(); return; }
    if (d.headcount !== '' && Number(d.headcount) < 0) { toast('人數不可為負數'); return; }
    d.crew = d.crew.filter((c) => c.me || String(c.name || '').trim() || (c.pay !== '' && c.pay != null));
    const noName = d.crew.find((c) => !c.me && !String(c.name || '').trim());
    if (noName) { toast('有一位人員還沒填姓名'); crewBox.scrollIntoView({ block: 'center' }); return; }
    const noPay = d.crew.find((c) => c.pay === '' || c.pay == null);
    if (noPay) { toast(`請填寫「${noPay.me ? '我自己' : noPay.name}」的薪資（沒有請填 0）`); crewBox.scrollIntoView({ block: 'center' }); return; }
    const keys = d.crew.map((c) => `${c.me ? '我自己' : c.name.trim()}${c.job ? '・' + c.job : ''}`);
    const dup = keys.find((n, i) => keys.indexOf(n) !== i);
    if (dup) { toast(`「${dup}」重複了，請合併成一筆`); crewBox.scrollIntoView({ block: 'center' }); return; }
    const btn = el.querySelector('#save');
    btn.disabled = true;
    try {
      clearTimeout(timer);
      const saved = await saveOrder(d);
      localStorage.removeItem(draftKey);
      await rememberPeople(saved.crew);
      toast(editing ? '已更新派遣' : '已新增派遣');
      location.replace('#/order/' + saved.id);
    } catch (e) {
      btn.disabled = false;
      toast('儲存失敗：' + (e.message || e));
    }
  });
  el.querySelector('#cancel').addEventListener('click', async () => {
    if ((dirty || restored) && !(await confirmBox({ title: '放棄這次的修改？', message: '尚未儲存的內容與草稿將會清除。', ok: '放棄修改', danger: true }))) return;
    clearTimeout(timer);
    localStorage.removeItem(draftKey);
    if (history.length > 1) history.back(); else location.hash = '#/home';
  });
}

// 金額分配：總金額分成發給別人、我的薪資、抽傭
function splitRows(o) {
  const x = L.split(o);
  return `<div><span>公司給的總額</span><b>${money(x.total)}</b></div>
    <div><span>發給別人</span><b>${money(x.payout)}</b></div>
    <div><span>我的薪資</span><b>${money(x.wage)}</b></div>
    <div><span>抽傭</span><b class="${x.commission < 0 ? 'neg' : ''}">${money(x.commission)}</b></div>
    <div class="mine"><span>我的收入（薪資＋抽傭）</span><b class="${x.mine < 0 ? 'neg' : ''}">${money(x.mine)}</b></div>
    ${x.openHeads ? `<p>還有 ${x.openHeads} 人沒填，剩下的 ${money(x.open)} 先不計入你的收入。</p>` : ''}
    ${x.commission < 0 ? '<p>要發的薪資超過公司給的總額，請確認。</p>' : ''}`;
}

/* ================= 明細 ================= */
export function orderDetail(el, r) {
  const o = state.orders.find((x) => x.id === r.arg);
  if (!o) { el.innerHTML = notFound(); return; }
  const s = state.settings;
  const cfs = (s.customFields || []).filter((f) => (o.custom || {})[f.id] !== undefined && (o.custom || {})[f.id] !== '');
  const remindInfo = !s.reminderEnabled ? '總開關關閉' : o.remind === false ? '已關閉'
    : (o.status === 'cancelled' || o.status === 'done') ? `不提醒（${L.STATUS[o.status]}）`
    : (() => { const d = L.reminderAt(o, s); return `${d.getMonth() + 1}/${d.getDate()} ${L.pad(d.getHours())}:${L.pad(d.getMinutes())}`; })();

  el.innerHTML = `
    <div class="card">
      <div class="detail-head">
        <div>${statusChip(o.status)}</div>
        <div class="d-date">${esc(dateLabel(o.date, true))}</div>
        <div class="d-time">${esc(timeRange(o) || '未填時間')}</div>
      </div>
      <div class="total-box" style="margin:10px 0 14px"><span>公司給的總額</span><output>${money(o.total)}</output></div>
      <dl class="dl">
        <dt>工作地點</dt><dd>${esc(o.location || '—')}</dd>
        <dt>禮廳名稱</dt><dd>${esc(o.hall || '—')}</dd>
        <dt>禮儀公司</dt><dd>${o.company ? `<a class="gold" href="#/company/${encodeURIComponent(o.company)}">${esc(o.company)} ›</a>` : '—'}</dd>
        <dt>派遣人數</dt><dd>${num(o.headcount)} 人</dd>
        ${cfs.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(o.custom[f.id])}</dd>`).join('')}
        <dt>提醒</dt><dd>${esc(remindInfo)}</dd>
        <dt>備註</dt><dd>${esc(o.note || '—')}</dd>
      </dl>
    </div>

    <div class="section-title"><span>每個人的工作與薪資</span><a href="#/edit/${esc(o.id)}">${(o.crew || []).length ? '修改' : '＋ 加入人員'}</a></div>
    <div class="card" id="crewCard">
      ${(o.crew || []).length ? `${o.crew.map((c, i) => `<div class="pay-row"><span class="grow">${c.me ? '我自己' : `<a class="gold" href="#/person/${encodeURIComponent(c.name)}?m=${o.date.slice(0, 7)}">${esc(c.name)} ›</a>`}${c.job ? `<div class="small muted">${esc(c.job)}</div>` : ''}</span><b>${money(c.pay)}</b>
        ${c.me ? '<span class="pay-btn"></span>' : payButton(c, `data-pay="${i}"`)}</div>`).join('')}
      <div class="split" style="margin-top:10px">${splitRows(o)}</div>`
      : '<div class="empty">還沒填人員，無法算出你的抽傭</div>'}
    </div>

    <div class="section-title"><span>快速變更狀態</span></div>
    <div class="seg" id="quick">${Object.entries(L.STATUS).map(([k, v]) => `<button type="button" data-st="${k}" class="${o.status === k ? 'on' : ''}">${v}</button>`).join('')}</div>

    <div class="btns" style="margin-top:16px">
      <a class="btn btn-primary" href="#/edit/${esc(o.id)}">${ICONS.edit}修改</a>
      <a class="btn" href="#/new?copy=${esc(o.id)}">${ICONS.copy}複製一筆</a>
    </div>
    <div class="btns" style="margin-top:10px">
      <button class="btn" id="ics">${ICONS.cal}加入手機行事曆</button>
      <button class="btn btn-danger" id="del">${ICONS.trash}刪除</button>
    </div>
    <p class="muted small" style="text-align:center;margin-top:14px">建立 ${new Date(o.createdAt).toLocaleString('zh-TW', { hour12: false })} · 修改 ${new Date(o.updatedAt).toLocaleString('zh-TW', { hour12: false })}</p>`;

  el.querySelector('#quick').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-st]');
    if (!b || b.dataset.st === o.status) return;
    await saveOrder({ id: o.id, status: b.dataset.st });
    toast('狀態已改為「' + L.STATUS[b.dataset.st] + '」');
  });
  el.querySelector('#crewCard').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pay]');
    if (!b) return;
    const c = o.crew[+b.dataset.pay];
    await setPaid(o.id, +b.dataset.pay, !c.paid);
    toast(c.paid ? `${c.name} 已改回未發` : `${c.name} 已發 ${money(c.pay)}`);
  });
  el.querySelector('#ics').addEventListener('click', () => {
    download(icsBlob([o], s), `禮勤_${o.date}_${(o.hall || o.location || '派遣').slice(0, 12)}.ics`);
    toast('已產生行事曆檔，開啟後選「加入行事曆」');
  });
  el.querySelector('#del').addEventListener('click', async () => {
    if (!(await confirmBox({ title: '刪除這筆派遣？', message: `${dateLabel(o.date)} ${o.hall || o.location || ''}\n刪除後可在 6 秒內按「復原」。`, ok: '刪除', danger: true }))) return;
    const removed = await removeOrder(o.id);
    location.replace('#/calendar?date=' + o.date);
    toast('已刪除派遣', { action: '復原', onAction: async () => { await putRawOrder(removed); toast('已復原'); } });
  });
}

const notFound = () => `<div class="card empty" style="margin-top:20px"><b>找不到這筆派遣</b>可能已被刪除。<div style="margin-top:12px"><a class="btn" href="#/home">回首頁</a></div></div>`;
