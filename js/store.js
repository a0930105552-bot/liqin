// 禮勤 資料層：所有訂單與設定都只存在本機 IndexedDB
import { APP_VERSION } from './version.js';

const L = self.LQ;
export const state = { db: null, orders: [], settings: { ...L.DEFAULT_SETTINGS } };
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

const cmp = (a, b) => (a.date + (a.startTime || '99')).localeCompare(b.date + (b.startTime || '99'));

export async function init() {
  state.db = await L.openDB();
  await load();
}
async function load() {
  const [orders, settings] = await Promise.all([L.getAll(state.db, 'orders'), L.loadSettings(state.db)]);
  state.orders = orders.sort(cmp);
  state.settings = settings;
}
export async function refresh() { await load(); emit(); }

export function newId() {
  if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

// 人員與薪資：[{ name, job, pay, me, paid, paidAt }]；舊訂單沒有這個欄位時視為尚未填寫
function normalizeCrew(crew) {
  if (!Array.isArray(crew)) return [];
  return crew.filter((c) => c && (c.me || String(c.name || '').trim())).map((c) => {
    const out = { name: c.me ? '我' : String(c.name).trim().slice(0, 30), job: String(c.job || '').trim().slice(0, 20), pay: Math.max(0, Math.round(Number(c.pay) || 0)), me: !!c.me, paid: !c.me && !!c.paid };
    if (out.paid) out.paidAt = c.paidAt || Date.now();
    return out;
  });
}

export function normalizeOrder(o, prev) {
  const now = Date.now();
  const out = {
    id: o.id || newId(),
    date: o.date,
    startTime: o.startTime || '',
    endTime: o.endTime || '',
    location: (o.location || '').trim(),
    hall: (o.hall || '').trim(),
    company: (o.company || '').trim(),
    headcount: Math.max(0, parseInt(o.headcount, 10) || 0),
    unitPrice: Math.max(0, Math.round(Number(o.unitPrice) || 0)), // 1.2 版以前的欄位，只為保留舊紀錄
    total: L.calcTotal(o),
    note: (o.note || '').trim(),
    status: L.STATUS[o.status] ? o.status : 'pending',
    remind: o.remind !== false,
    custom: o.custom && typeof o.custom === 'object' ? o.custom : {},
    crew: normalizeCrew(o.crew),
    createdAt: (prev && prev.createdAt) || o.createdAt || now,
    updatedAt: o.updatedAt || now,
  };
  out.headcount = Math.max(out.headcount, L.headsOf(out.crew));
  return out;
}

export async function saveOrder(data) {
  const prev = data.id ? state.orders.find((x) => x.id === data.id) : null;
  const o = normalizeOrder({ ...prev, ...data, updatedAt: Date.now() }, prev);
  await L.put(state.db, 'orders', o);
  await refresh();
  requestPersist();
  return o;
}
export async function removeOrder(id) {
  const o = state.orders.find((x) => x.id === id);
  await L.del(state.db, 'orders', id);
  await refresh();
  return o;
}
export async function putRawOrder(o) { await L.put(state.db, 'orders', o); await refresh(); }

export async function updateSettings(patch) {
  const s = { ...state.settings, ...patch };
  await L.saveSettings(state.db, s);
  state.settings = s;
  emit();
}

/* ---------- 備份 / 還原 ---------- */
// 2：訂單加入人員薪資（crew）；3：總額改為直接填寫，人員加入工作內容。
// 舊版 App 會拒絕還原較新的備份，避免金額被算錯；版本 1、2 的舊備份仍可還原。
const BACKUP_VERSION = 3;
export function buildBackup() {
  return {
    app: '禮勤', format: 'liqin-backup', formatVersion: BACKUP_VERSION,
    dbVersion: L.DB_VERSION, appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
    orders: state.orders, settings: state.settings,
  };
}

// 舊格式升級入口（未來 formatVersion 變更時在這裡轉換）
function migrateBackup(b) {
  if (!b || typeof b !== 'object') throw new Error('檔案內容不是禮勤備份');
  if (Array.isArray(b)) b = { format: 'liqin-backup', formatVersion: 1, orders: b, settings: null };
  if (b.format !== 'liqin-backup' || !Array.isArray(b.orders)) throw new Error('這不是禮勤的備份檔（JSON 格式不符）');
  if ((b.formatVersion || 1) > BACKUP_VERSION) throw new Error('此備份來自較新版本的禮勤，請先更新 App 後再還原');
  return b;
}

export function parseBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('無法讀取檔案：不是有效的 JSON'); }
  b = migrateBackup(b);
  const bad = [];
  const orders = [];
  b.orders.forEach((o, i) => {
    if (!o || !/^\d{4}-\d{2}-\d{2}$/.test(o.date || '')) { bad.push(i + 1); return; }
    orders.push(normalizeOrder(o, o));
  });
  return { orders, settings: b.settings, exportedAt: b.exportedAt, bad };
}

export async function importBackup(parsed, mode) {
  await createSnapshot('還原前自動快照');
  if (mode === 'replace') {
    await L.putMany(state.db, 'orders', parsed.orders, true);
    if (parsed.settings) {
      const keep = { lastBackupAt: state.settings.lastBackupAt, lastSnapshotDay: state.settings.lastSnapshotDay };
      await L.saveSettings(state.db, { ...L.DEFAULT_SETTINGS, ...parsed.settings, ...keep });
    }
  } else {
    const cur = new Map(state.orders.map((o) => [o.id, o]));
    const toPut = parsed.orders.filter((o) => !cur.has(o.id) || (o.updatedAt || 0) > (cur.get(o.id).updatedAt || 0));
    await L.putMany(state.db, 'orders', toPut, false);
    if (parsed.settings) {
      const merge = (key, id) => {
        const mine = state.settings[key] || [];
        const have = new Set(mine.map((x) => x[id]));
        return [...mine, ...(Array.isArray(parsed.settings[key]) ? parsed.settings[key] : []).filter((x) => x && x[id] && !have.has(x[id]))];
      };
      await L.saveSettings(state.db, { ...state.settings, customFields: merge('customFields', 'id'), people: merge('people', 'name') });
    }
  }
  await refresh();
}

/* ---------- 裝置內自動快照（防誤刪；換手機仍需 JSON 備份） ---------- */
export async function createSnapshot(reason) {
  const snap = { id: Date.now(), reason, at: new Date().toISOString(), count: state.orders.length, data: buildBackup() };
  await L.put(state.db, 'snapshots', snap);
  const all = (await L.getAll(state.db, 'snapshots')).sort((a, b) => b.id - a.id);
  for (const s of all.slice(10)) await L.del(state.db, 'snapshots', s.id);
  return snap;
}
export async function listSnapshots() {
  return (await L.getAll(state.db, 'snapshots')).sort((a, b) => b.id - a.id);
}
export async function restoreSnapshot(id) {
  const snap = await L.get(state.db, 'snapshots', id);
  if (!snap) throw new Error('找不到這個快照');
  await importBackup(parseBackup(JSON.stringify(snap.data)), 'replace');
}
export async function dailySnapshot() {
  const today = L.ymd(new Date());
  if (state.settings.lastSnapshotDay === today || !state.orders.length) return;
  await createSnapshot('每日自動快照');
  await updateSettings({ lastSnapshotDay: today });
}
export async function clearAllOrders() {
  await createSnapshot('清除資料前自動快照');
  await L.clear(state.db, 'orders');
  await refresh();
}

/* ---------- 持久化儲存：降低瀏覽器自動清除資料的機率 ---------- */
let persistAsked = false;
export async function requestPersist() {
  if (persistAsked || !navigator.storage || !navigator.storage.persist) return;
  persistAsked = true;
  try { if (!(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* 不支援時略過 */ }
}

/* ---------- 人員名單與發薪 ---------- */
// 訂單裡出現的新名字自動加入名單（薪資依工作內容不同，由 lastPay 從過去紀錄帶入）
export async function rememberPeople(crew) {
  const people = [...(state.settings.people || [])];
  let changed = false;
  crew.filter((c) => !c.me && c.name).forEach((c) => {
    if (!people.some((p) => p.name === c.name)) { people.push({ name: c.name, pay: '' }); changed = true; }
  });
  if (changed) await updateSettings({ people });
}
const crewNames = (o) => new Set((o.crew || []).filter((c) => !c.me).map((c) => c.name));
// 這個人上次做同一種工作的薪資
export function lastPay(who, job) {
  if (!job) return '';
  for (let i = state.orders.length - 1; i >= 0; i--) {
    const c = (state.orders[i].crew || []).find((x) => x.job === job && (who.me ? x.me : !x.me && x.name === who.name));
    if (c) return c.pay;
  }
  return '';
}
// 工作內容選項：內建項目＋自己在「其他」填過的
export function jobList() {
  const extra = new Set();
  state.orders.forEach((o) => (o.crew || []).forEach((c) => { if (c.job && !L.JOBS.includes(c.job)) extra.add(c.job); }));
  return [...L.JOBS.slice(0, -1), ...extra, L.JOBS[L.JOBS.length - 1]];
}
// 名單＋曾出現在訂單裡的人，常合作的排前面
export function peopleList() {
  const m = new Map((state.settings.people || []).map((p) => [p.name, { name: p.name, pay: p.pay ?? '', n: 0, listed: true }]));
  state.orders.forEach((o) => (o.crew || []).forEach((c) => {
    if (c.me) return;
    if (!m.has(c.name)) m.set(c.name, { name: c.name, pay: '', n: 0, listed: false });
  }));
  state.orders.filter(active).forEach((o) => crewNames(o).forEach((k) => m.get(k).n++));
  return [...m.values()].sort((a, b) => b.n - a.n);
}
async function updateCrew(orders, fn) {
  const now = Date.now();
  const changed = [];
  orders.forEach((o) => {
    let hit = false;
    const crew = (o.crew || []).map((c, i) => { const n = fn(c, i, o); if (n !== c) hit = true; return n; });
    if (hit) changed.push(normalizeOrder({ ...o, crew, updatedAt: now }, o));
  });
  if (changed.length) await L.putMany(state.db, 'orders', changed, false);
  await refresh();
  return changed.length;
}
export function setPaid(orderId, index, paid) {
  return updateCrew(state.orders.filter((o) => o.id === orderId), (c, i) => (i === index ? { ...c, paid, paidAt: paid ? Date.now() : undefined } : c));
}
export function payAll(orders, name) {
  return updateCrew(orders, (c) => (!c.me && c.name === name && !c.paid ? { ...c, paid: true, paidAt: Date.now() } : c));
}
export async function renamePerson(from, to) {
  await updateCrew(state.orders, (c) => (!c.me && c.name === from ? { ...c, name: to } : c));
  const people = [];
  (state.settings.people || []).forEach((p) => {
    const q = p.name === from ? { ...p, name: to } : p;
    if (!people.some((x) => x.name === q.name)) people.push(q);
  });
  await updateSettings({ people });
}

/* ---------- 查詢輔助 ---------- */
// 未發薪資只計算工作日已到的派遣，未來的工作不算欠款
export const isDue = (o) => o.date <= L.ymd(new Date());
// 一段期間的金額分配（不含取消）
export function summarizePay(list) {
  const r = { payout: 0, wage: 0, commission: 0, mine: 0, open: 0, openOrders: 0, unpaid: 0, people: new Map() };
  list.filter((o) => o.status !== 'cancelled').forEach((o) => {
    const s = L.split(o);
    ['payout', 'wage', 'commission', 'mine', 'open'].forEach((k) => { r[k] += s[k]; });
    if (s.pending) r.openOrders++;
    const seen = new Set();
    (o.crew || []).forEach((c) => {
      if (c.me) return;
      const p = r.people.get(c.name) || { n: 0, pay: 0, unpaid: 0 };
      if (!seen.has(c.name)) { seen.add(c.name); p.n++; }
      p.pay += c.pay;
      if (!c.paid && isDue(o)) { p.unpaid += c.pay; r.unpaid += c.pay; }
      r.people.set(c.name, p);
    });
  });
  return r;
}
export const active = (o) => o.status !== 'cancelled';
export function summarize(list) {
  const a = list.filter(active);
  return { n: a.length, people: a.reduce((s, o) => s + o.headcount, 0), money: a.reduce((s, o) => s + o.total, 0) };
}
export function ordersOn(date) { return state.orders.filter((o) => o.date === date); }
export function uniqueValues(key) {
  const m = new Map();
  state.orders.forEach((o) => { const v = o[key]; if (v) m.set(v, (m.get(v) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
}
