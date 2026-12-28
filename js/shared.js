/*
 * 禮勤 共用核心（網頁與 Service Worker 共用）
 * - IndexedDB 資料庫開啟與「只增不刪」的升級規則
 * - 日期工具
 * - 前一天提醒的計算與防重複通知
 * 這個檔案是一般 script（非 module），以便 Service Worker 用 importScripts 載入。
 */
(function (g) {
  'use strict';

  const DB_NAME = 'liqin-db';
  const DB_VERSION = 1; // 資料庫結構版本：只可往上加，且每一版只「新增」結構

  /* ---------------- 資料庫 ---------------- */
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = req.result;
        const old = e.oldVersion || 0;
        // 累進式升級：從舊版一路升到新版，每一步只新增資料表／索引，絕不刪除既有資料。
        if (old < 1) {
          const orders = db.createObjectStore('orders', { keyPath: 'id' });
          orders.createIndex('date', 'date');
          orders.createIndex('company', 'company');
          db.createObjectStore('settings', { keyPath: 'key' });   // 個人化設定
          db.createObjectStore('notified', { keyPath: 'key' });   // 已發送提醒（防重複）
          db.createObjectStore('snapshots', { keyPath: 'id' });   // 裝置內自動快照
        }
        // 未來升級範例（請照此模式，不要刪除任何 store）：
        // if (old < 2) { req.transaction.objectStore('orders').createIndex('status', 'status'); }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close(); // 讓新版本可以順利升級
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => console.warn('[禮勤] 資料庫升級等待其他分頁關閉中');
    });
  }

  function run(db, store, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let result;
      const r = fn(tx.objectStore(store));
      if (r && typeof r === 'object' && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('交易中止'));
    });
  }
  const getAll = (db, store) => run(db, store, 'readonly', (s) => s.getAll());
  const get = (db, store, key) => run(db, store, 'readonly', (s) => s.get(key));
  const put = (db, store, val) => run(db, store, 'readwrite', (s) => s.put(val));
  const del = (db, store, key) => run(db, store, 'readwrite', (s) => s.delete(key));
  const clear = (db, store) => run(db, store, 'readwrite', (s) => s.clear());
  const putMany = (db, store, vals, clearFirst) =>
    run(db, store, 'readwrite', (s) => { if (clearFirst) s.clear(); vals.forEach((v) => s.put(v)); });

  /* ---------------- 設定 ---------------- */
  const DEFAULT_SETTINGS = {
    companyName: '',
    logo: '',
    accent: '#B8975A',
    dark: false,
    reminderEnabled: true,
    reminderDaysBefore: 1,
    reminderTime: '20:00',
    defaultUnitPrice: '',
    defaultPay: '',
    people: [],
    defaultStart: '',
    defaultEnd: '',
    showLocation: true,
    showHall: true,
    showNote: true,
    customFields: [], // [{id, label, type:'text'|'number'|'date'}]
    backupRemindDays: 7,
    lastBackupAt: 0,
    lastSnapshotDay: '',
  };
  async function loadSettings(db) {
    const rec = await get(db, 'settings', 'app');
    return Object.assign({}, DEFAULT_SETTINGS, rec && rec.value);
  }
  const saveSettings = (db, s) => put(db, 'settings', { key: 'app', value: s });

  /* ---------------- 日期 ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYMD = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  function atTime(dateStr, timeStr) {
    const d = parseYMD(dateStr);
    if (timeStr) { const [h, m] = timeStr.split(':').map(Number); d.setHours(h, m, 0, 0); }
    return d;
  }

  /* ---------------- 訂單 ---------------- */
  const STATUS = { pending: '待確認', confirmed: '已確認', done: '已完成', cancelled: '已取消' };
  // 公司給的總額；1.2 版以前的備份或草稿若沒有總額，用當時的「人數 × 單人收費」換算
  const calcTotal = (o) => (o.total !== undefined && o.total !== null && o.total !== ''
    ? Math.max(0, Math.round(Number(o.total) || 0))
    : Math.round((Number(o.headcount) || 0) * (Number(o.unitPrice) || 0)));

  /* ---------------- 薪資與抽傭 ----------------
   * 訂單的 total 是公司給的總額；crew：[{ name, job, pay, me, paid, paidAt }]，me = 我自己。
   * 同一個人同一場可以做兩種工作（兩列），人數只算一人。
   * 總額 = 發給別人 payout + 我的薪資 wage + 抽傭 commission + 待分配 open
   * 人員還沒填完時，剩下的錢先列為待分配，不會被誤算成自己的收入
   */
  const JOBS = ['禮生', '招待', '禮生送火', '做七', '接體', '晉塔', '百日法事', '對年法事', '其他'];
  const headsOf = (crew) => new Set((crew || []).map((c) => (c.me ? '\u0000me' : String(c.name || '').trim() || c))).size;
  function split(o) {
    const crew = Array.isArray(o.crew) ? o.crew : [];
    const total = calcTotal(o);
    const sum = (list) => list.reduce((a, c) => a + (Number(c.pay) || 0), 0);
    const payout = sum(crew.filter((c) => !c.me));
    const wage = sum(crew.filter((c) => c.me));
    const openHeads = Math.max(0, (Number(o.headcount) || 0) - headsOf(crew));
    const pending = openHeads > 0 || !crew.length;
    const rest = total - payout - wage;
    const open = pending ? Math.max(0, rest) : 0;
    const commission = rest - open;
    return { total, payout, wage, commission, mine: wage + commission, open, openHeads, pending };
  }

  /* ---------------- 提醒 ---------------- */
  function reminderAt(o, s) {
    const d = addDays(parseYMD(o.date), -(Number(s.reminderDaysBefore) || 0));
    const [h, m] = (s.reminderTime || '20:00').split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  }
  const workStart = (o) => atTime(o.date, o.startTime || '23:59');
  // 只有「待確認／已確認」且個別提醒未關閉的訂單會提醒；取消或完成即不再提醒
  const eligible = (o, s) => !!s.reminderEnabled && o.remind !== false && (o.status === 'pending' || o.status === 'confirmed');
  // 提醒識別碼：日期、開始時間或提醒時間改變 → 視為新的提醒（重新安排）；只改備註不會重複提醒
  const reminderKey = (o, s) => `${o.id}|${o.date}|${o.startTime || ''}|${reminderAt(o, s).getTime()}`;

  function upcomingReminders(orders, s) {
    return orders
      .filter((o) => eligible(o, s))
      .map((o) => ({ order: o, at: reminderAt(o, s), start: workStart(o), key: reminderKey(o, s) }))
      .sort((a, b) => a.at - b.at);
  }

  // 取得「已到提醒時間、工作尚未開始、且尚未通知過」的提醒，並在同一個交易中標記為已通知。
  // 網頁與 Service Worker 同時檢查也不會重複（IndexedDB 寫入交易會排隊執行）。
  async function claimDue(db, now) {
    now = now || new Date();
    const s = await loadSettings(db);
    if (!s.reminderEnabled) return [];
    const orders = await getAll(db, 'orders');
    const cands = upcomingReminders(orders, s).filter((r) => r.at <= now && r.start > now);
    if (!cands.length) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction('notified', 'readwrite');
      const st = tx.objectStore('notified');
      const claimed = [];
      cands.forEach((r) => {
        const q = st.get(r.key);
        q.onsuccess = () => {
          if (!q.result) { st.put({ key: r.key, at: Date.now(), orderId: r.order.id }); claimed.push(r); }
        };
      });
      tx.oncomplete = () => resolve(claimed);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function pruneNotified(db) {
    const all = await getAll(db, 'notified');
    const limit = Date.now() - 90 * 86400000;
    const old = all.filter((n) => n.at < limit);
    if (old.length) await run(db, 'notified', 'readwrite', (s) => { old.forEach((n) => s.delete(n.key)); });
  }

  function reminderText(o) {
    const d = parseYMD(o.date);
    const wd = '日一二三四五六'[d.getDay()];
    const time = [o.startTime, o.endTime].filter(Boolean).join('–');
    return {
      title: `禮勤提醒｜${d.getMonth() + 1}/${d.getDate()}（${wd}）派遣工作`,
      body: [time, o.hall || o.location, o.company, o.headcount ? `${o.headcount} 人` : ''].filter(Boolean).join('｜') || '請查看派遣內容',
    };
  }

  g.LQ = {
    DB_NAME, DB_VERSION, openDB, getAll, get, put, del, clear, putMany,
    DEFAULT_SETTINGS, loadSettings, saveSettings,
    pad, ymd, parseYMD, addDays, atTime,
    STATUS, calcTotal, JOBS, headsOf, split,
    reminderAt, workStart, eligible, reminderKey, upcomingReminders, claimDue, pruneNotified, reminderText,
  };
})(typeof self !== 'undefined' ? self : globalThis);
