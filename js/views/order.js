// 訂單：新增／修改表單、明細
import { state, saveOrder, removeOrder, putRawOrder, uniqueValues } from '../store.js';
import { esc, money, num, dateLabel, statusChip, toast, confirmBox, download, ICONS, timeRange } from '../ui.js';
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
  else if (copySrc) o = { ...copySrc, id: undefined, status: 'pending', remind: true, custom: { ...copySrc.custom }, date: r.query.get('date') || copySrc.date };
  else o = { company: r.query.get('company') || '', date: r.query.get('date') || L.ymd(new Date()), startTime: s.defaultStart, endTime: s.defaultEnd, headcount: 1, unitPrice: s.defaultUnitPrice, status: 'pending', remind: true, custom: {} };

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
        <div class="field"><label for="hc">派遣人力數量</label>
          <div class="stepper"><button type="button" data-step="-1" aria-label="減少">−</button>
          <input type="number" id="hc" name="headcount" inputmode="numeric" min="0" step="1" value="${esc(o.headcount ?? 0)}">
          <button type="button" data-step="1" aria-label="增加">＋</button></div></div>
        <div class="field"><label for="up">單人收費（元）</label>
          <input type="number" id="up" name="unitPrice" inputmode="numeric" min="0" step="1" placeholder="0" value="${esc(o.unitPrice ?? '')}"></div>
      </div>
      <div class="total-box"><span>總金額（自動計算）</span><output id="total">${money(L.calcTotal(o))}</output></div>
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
    return data;
  };
  const updateTotal = () => {
    const d = collect();
    el.querySelector('#total').textContent = money(L.calcTotal(d));
  };
  let dirty = false, timer;
  const saveDraft = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), data: collect() })); el.querySelector('#draftNote').textContent = '草稿已自動保存'; } catch { /* 空間不足時略過 */ }
    }, 400);
  };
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
    const btn = el.querySelector('#save');
    btn.disabled = true;
    try {
      clearTimeout(timer);
      const saved = await saveOrder(d);
      localStorage.removeItem(draftKey);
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
      <div class="total-box" style="margin:10px 0 14px"><span>${num(o.headcount)} 人 × ${money(o.unitPrice)}</span><output>${money(o.total)}</output></div>
      <dl class="dl">
        <dt>工作地點</dt><dd>${esc(o.location || '—')}</dd>
        <dt>禮廳名稱</dt><dd>${esc(o.hall || '—')}</dd>
        <dt>禮儀公司</dt><dd>${o.company ? `<a class="gold" href="#/company/${encodeURIComponent(o.company)}">${esc(o.company)} ›</a>` : '—'}</dd>
        <dt>派遣人數</dt><dd>${num(o.headcount)} 人</dd>
        <dt>單人收費</dt><dd>${money(o.unitPrice)}</dd>
        ${cfs.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(o.custom[f.id])}</dd>`).join('')}
        <dt>提醒</dt><dd>${esc(remindInfo)}</dd>
        <dt>備註</dt><dd>${esc(o.note || '—')}</dd>
      </dl>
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
