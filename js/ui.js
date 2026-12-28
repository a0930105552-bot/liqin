// 禮勤 介面共用工具
const L = self.LQ;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (n) => (Number(n) || 0).toLocaleString('zh-TW');
export const money = (n) => '$' + num(Math.round(Number(n) || 0));
export const WD = '日一二三四五六';
export function dateLabel(ymd, withYear) {
  const d = L.parseYMD(ymd);
  return `${withYear ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`;
}
export const todayStr = () => L.ymd(new Date());
export const timeRange = (o) => [o.startTime, o.endTime].filter(Boolean).join('–');

export const ICONS = {
  left: '<svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 21V9M7 14l5-5 5 5M5 3h14"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="m16 6-4-4-4 4M12 2v13"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>',
  qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-4M14 18v3"/></svg>',
};

export function statusChip(st) {
  return `<span class="chip chip-${esc(st)}">${esc(L.STATUS[st] || st)}</span>`;
}

// 發薪狀態按鈕：點一下切換已發／未發
export const payButton = (c, attr) => `<button type="button" class="btn btn-sm pay-btn ${c.paid ? 'paid' : ''}" ${attr} aria-pressed="${!!c.paid}">${c.paid ? '✓ 已發' : '未發'}</button>`;

export function orderCard(o, opts = {}) {
  const title = o.hall || o.location || '未填地點';
  const sub = [o.company || '未填禮儀公司', o.hall && o.location ? o.location : ''].filter(Boolean).join(' · ');
  return `<a class="ocard st-${esc(o.status)}" href="#/order/${esc(o.id)}">
    <div class="ocard-time">${opts.showDate ? `<div class="ocard-date">${esc(dateLabel(o.date).replace(/（.）/, ''))}</div>` : ''}
      <b>${esc(o.startTime || '—')}</b><span>${esc(o.endTime || '')}</span></div>
    <div class="grow"><div class="ocard-title">${esc(title)}</div><div class="ocard-sub">${esc(sub)}</div>
      <div style="margin-top:4px">${statusChip(o.status)}</div></div>
    <div class="ocard-side"><div class="ocard-people">${num(o.headcount)}<small>人</small></div><div class="ocard-money">${money(o.total)}</div></div>
  </a>`;
}

export function orderList(list, opts) {
  if (!list.length) return `<div class="card empty"><b>${esc((opts && opts.emptyTitle) || '尚無派遣')}</b>${esc((opts && opts.emptyText) || '')}</div>`;
  return `<div class="olist">${list.map((o) => orderCard(o, opts)).join('')}</div>`;
}

/* ---------- Toast ---------- */
let toastTimer;
export function toast(msg, opts = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `<div class="toast-inner"><span>${esc(msg)}</span>${opts.action ? `<button type="button">${esc(opts.action)}</button>` : ''}</div>`;
  if (opts.action) el.querySelector('button').onclick = () => { hide(); opts.onAction && opts.onAction(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  const hide = () => el.classList.remove('show');
  toastTimer = setTimeout(hide, opts.ms || (opts.action ? 6000 : 2600));
}

/* ---------- Modal ---------- */
export function choose({ title, message = '', options, html = '' }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal');
    root.innerHTML = `<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}${html}
      <div class="btns">${options.map((o, i) => `<button type="button" class="btn ${o.cls || ''}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div>
    </div></div>`;
    const close = (v) => { root.innerHTML = ''; resolve(v); };
    root.querySelector('.modal-back').addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-back')) return close(null);
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      const opt = options[+b.dataset.i];
      if (opt.value === '__input__') return close(root.querySelector('.modal input')?.value ?? '');
      close(opt.value);
    });
    root.querySelector('.modal input')?.focus();
  });
}
export async function confirmBox({ title, message, ok = '確定', cancel = '取消', danger = false }) {
  const v = await choose({ title, message, options: [
    { label: ok, value: true, cls: danger ? 'btn-danger-fill' : 'btn-primary' },
    { label: cancel, value: false },
  ] });
  return v === true;
}
export async function promptBox({ title, message, placeholder = '', ok = '確定', danger = false }) {
  const v = await choose({
    title, message,
    html: `<div class="field"><input class="input" placeholder="${esc(placeholder)}" autocomplete="off"></div>`,
    options: [{ label: ok, value: '__input__', cls: danger ? 'btn-danger-fill' : 'btn-primary' }, { label: '取消', value: null }],
  });
  return v;
}

/* ---------- 檔案 ---------- */
export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function shareFile(blob, filename, title) {
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: title || filename });
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancel';
  }
  return false;
}
export function readFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}
export const stamp = () => { const d = new Date(); return `${L.ymd(d)}_${L.pad(d.getHours())}${L.pad(d.getMinutes())}`; };
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
