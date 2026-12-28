// 禮勤 匯出：Excel（.xlsx）、CSV、JSON 備份、行事曆（.ics）
import { zipBytes } from './zip.js';

const L = self.LQ;
const WD = '日一二三四五六';

/* ---------- 表格資料 ---------- */
// withPay：加上薪資與抽傭欄位。單一禮儀公司的匯出可能會傳給對方，所以預設不含。
export function orderRows(orders, settings, withPay = false) {
  const cfs = (settings && settings.customFields) || [];
  const head = ['派遣日期', '星期', '開始時間', '結束時間', '工作地點', '禮廳名稱', '禮儀公司', '派遣人數', '總金額', '訂單狀態', '前一天提醒', '備註',
    ...(withPay ? ['人員', '發給別人', '我的薪資', '抽傭', '我的收入', '待分配金額'] : []),
    ...cfs.map((f) => f.label), '建立時間', '最後修改', '訂單編號'];
  const fmt = (t) => (t ? new Date(t).toLocaleString('zh-TW', { hour12: false }) : '');
  const rows = orders.map((o) => [
    o.date, WD[L.parseYMD(o.date).getDay()], o.startTime, o.endTime, o.location, o.hall, o.company,
    o.headcount, o.total, L.STATUS[o.status] || o.status, o.remind === false ? '關閉' : '開啟', o.note,
    ...(withPay ? payCells(o) : []),
    ...cfs.map((f) => { const v = (o.custom || {})[f.id]; return f.type === 'number' && v !== '' && v != null && isFinite(v) ? Number(v) : (v ?? ''); }),
    fmt(o.createdAt), fmt(o.updatedAt), o.id,
  ]);
  return [head, ...rows];
}

function payCells(o) {
  const x = L.split(o);
  return [(o.crew || []).map((c) => [c.me ? '我' : c.name, c.job, c.pay].filter((v) => v !== '' && v != null).join(' ')).join('、'), x.payout, x.wage, x.commission, x.mine, x.open];
}

const crewLines = (orders) => orders.filter((o) => o.status !== 'cancelled').flatMap((o) => (o.crew || []).map((c) => ({ o, c, name: c.me ? '我自己' : c.name })));
// 薪資明細：每人每場一列
export function payRows(orders) {
  return [['派遣日期', '姓名', '工作內容', '薪資', '發薪狀態', '發薪日期', '工作地點', '禮廳名稱', '禮儀公司', '訂單編號'],
    ...crewLines(orders).map(({ o, c, name }) => [o.date, name, c.job || '', c.pay, c.me ? '' : c.paid ? '已發' : '未發', c.paid && c.paidAt ? L.ymd(new Date(c.paidAt)) : '', o.location, o.hall, o.company, o.id])];
}
// 人員薪資：每人每月一列
export function personRows(orders) {
  const m = new Map();
  crewLines(orders).forEach(({ o, c, name }) => {
    const k = o.date.slice(0, 7) + '|' + (c.me ? 0 : 1) + name;
    const r = m.get(k) || { month: o.date.slice(0, 7), name, seen: new Set(), pay: 0, paid: 0, me: c.me };
    r.seen.add(o.id); r.pay += c.pay; if (c.paid) r.paid += c.pay;
    m.set(k, r);
  });
  return [['月份', '姓名', '場次', '薪資', '已發', '未發'],
    ...[...m.keys()].sort().map((k) => { const r = m.get(k); return [r.month, r.name, r.seen.size, r.pay, r.me ? '' : r.paid, r.me ? '' : r.pay - r.paid]; })];
}

export function monthRows(orders) {
  const m = new Map();
  orders.forEach((o) => {
    const k = o.date.slice(0, 7);
    if (!m.has(k)) m.set(k, { n: 0, people: 0, money: 0, done: 0, cancelled: 0, payout: 0, wage: 0, commission: 0, mine: 0, open: 0 });
    const r = m.get(k);
    if (o.status === 'cancelled') { r.cancelled++; return; }
    r.n++; r.people += o.headcount; r.money += o.total;
    if (o.status === 'done') r.done += o.total;
    const x = L.split(o);
    ['payout', 'wage', 'commission', 'mine', 'open'].forEach((f) => { r[f] += x[f]; });
  });
  const keys = [...m.keys()].sort();
  return [['月份', '有效訂單數', '派遣人次', '營收（不含取消）', '已完成金額', '取消筆數', '發給別人', '我的薪資', '抽傭', '我的收入', '待分配金額'],
    ...keys.map((k) => { const r = m.get(k); return [k, r.n, r.people, r.money, r.done, r.cancelled, r.payout, r.wage, r.commission, r.mine, r.open]; })];
}

export function companyRows(orders) {
  const m = new Map();
  orders.forEach((o) => {
    const k = o.company || '（未填）';
    if (!m.has(k)) m.set(k, { n: 0, people: 0, money: 0, first: o.date, last: o.date, cancelled: 0 });
    const r = m.get(k);
    if (o.date < r.first) r.first = o.date;
    if (o.date > r.last) r.last = o.date;
    if (o.status === 'cancelled') { r.cancelled++; return; }
    r.n++; r.people += o.headcount; r.money += o.total;
  });
  const list = [...m.entries()].sort((a, b) => b[1].money - a[1].money);
  return [['禮儀公司', '合作次數', '派遣人次', '合作金額', '首次合作', '最近合作', '取消筆數'],
    ...list.map(([k, r]) => [k, r.n, r.people, r.money, r.first, r.last, r.cancelled])];
}

/* ---------- CSV ---------- */
export function toCSV(rows) {
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (typeof v === 'string' && /^[=+@]/.test(s)) s = "'" + s; // 防止被 Excel 當成公式
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
export const csvBlob = (rows) => new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' });

/* ---------- XLSX ---------- */
const xesc = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function col(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

function sheetXML(rows) {
  const widths = rows[0].map((_, c) => Math.min(48, Math.max(8, ...rows.slice(0, 300).map((r) => {
    const v = r[c] == null ? '' : String(r[c]);
    return [...v].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0) + 2;
  }))));
  const data = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = col(ci) + (ri + 1);
    const style = ri === 0 ? ' s="1"' : '';
    if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
    if (v == null || v === '') return '';
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${data}</sheetData></worksheet>`;
}

export function xlsxBytes(sheets) {
  const safe = (n) => n.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31);
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => `<sheet name="${xesc(safe(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2EADA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>' },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXML(s.rows) })),
  ];
  return zipBytes(files);
}
export const xlsxBlob = (sheets) => new Blob([xlsxBytes(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

export function workbook(orders, settings) {
  return [
    { name: '訂單明細', rows: orderRows(orders, settings, true) },
    { name: '每月營收', rows: monthRows(orders) },
    { name: '禮儀公司合作', rows: companyRows(orders) },
    { name: '薪資明細', rows: payRows(orders) },
    { name: '人員薪資', rows: personRows(orders) },
  ];
}

/* ---------- ICS（手機行事曆，背景提醒最可靠的免費方式） ---------- */
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  // 每行最多 75 bytes（UTF-8），超過則折行
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const icsDT = (d) => `${d.getFullYear()}${L.pad(d.getMonth() + 1)}${L.pad(d.getDate())}T${L.pad(d.getHours())}${L.pad(d.getMinutes())}00`;
const icsDate = (d) => `${d.getFullYear()}${L.pad(d.getMonth() + 1)}${L.pad(d.getDate())}`;
const utcStamp = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function icsText(orders, settings) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Liqin//禮勤 1.0//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:禮勤派遣'];
  orders.forEach((o) => {
    const title = `【禮勤】${o.hall || o.location || '派遣工作'}${o.company ? '｜' + o.company : ''}${o.headcount ? ` ${o.headcount}人` : ''}`;
    const desc = [
      `日期：${o.date}`, `時間：${[o.startTime, o.endTime].filter(Boolean).join('–') || '未填'}`,
      `地點：${o.location || ''}`, `禮廳：${o.hall || ''}`, `禮儀公司：${o.company || ''}`,
      `人數：${o.headcount}　總金額：${o.total}`, `狀態：${L.STATUS[o.status]}`, o.note ? `備註：${o.note}` : '',
    ].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${o.id}@liqin`, `DTSTAMP:${utcStamp(Date.now())}`, `SEQUENCE:${Math.floor((o.updatedAt || 0) / 1000) % 2000000000}`,
      `LAST-MODIFIED:${utcStamp(o.updatedAt || Date.now())}`);
    if (o.startTime) {
      const s = L.atTime(o.date, o.startTime);
      let e = o.endTime ? L.atTime(o.date, o.endTime) : new Date(s.getTime() + 2 * 3600000);
      if (e <= s) e = new Date(e.getTime() + 86400000); // 跨夜
      lines.push(`DTSTART:${icsDT(s)}`, `DTEND:${icsDT(e)}`);
    } else {
      const d = L.parseYMD(o.date);
      lines.push(`DTSTART;VALUE=DATE:${icsDate(d)}`, `DTEND;VALUE=DATE:${icsDate(L.addDays(d, 1))}`);
    }
    lines.push(`SUMMARY:${icsEsc(title)}`, `LOCATION:${icsEsc([o.location, o.hall].filter(Boolean).join(' '))}`, `DESCRIPTION:${icsEsc(desc)}`,
      `STATUS:${o.status === 'cancelled' ? 'CANCELLED' : o.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED'}`);
    if (settings.reminderEnabled && o.remind !== false && o.status !== 'cancelled') {
      const start = L.workStart(o);
      const mins = Math.max(0, Math.round((start - L.reminderAt(o, settings)) / 60000));
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, `TRIGGER:-PT${mins}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
export const icsBlob = (orders, settings) => new Blob([icsText(orders, settings)], { type: 'text/calendar;charset=utf-8' });

export const jsonBlob = (obj) => new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
