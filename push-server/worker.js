/*
 * 禮勤 免費推播伺服器（Cloudflare Workers 免費方案 + D1 免費資料庫）
 *
 * 只做一件事：在每台手機設定的「提醒時間」到了，送一個「空的」喚醒訊息給那台手機。
 * 手機收到後，由禮勤在手機本機讀取訂單、產生通知內容。
 *
 * 伺服器上只存：
 *   - 裝置代號（隨機亂碼，不含任何個人資料）
 *   - 推播位址（由 Apple / Google 產生）
 *   - 提醒時間點（只有時間，沒有地點、禮儀公司、金額、備註等任何訂單內容）
 * 訂單資料完全不會上傳。
 *
 * 部署方式見 docs/雲端推播設定.md（全部在 Cloudflare 網頁上操作，不需要信用卡）。
 * 需要：D1 資料庫綁定名稱 DB、Cron 觸發「* * * * *」（每分鐘）。
 */

// 你的禮勤網址（推播服務要求提供聯絡網址；也用來限制只有禮勤網頁可以呼叫）
const SITE = 'https://a0930105552-bot.github.io/liqin/';

const MAX_TIMES = 300;              // 每台裝置最多保留的提醒時間數
const MAX_BODY = 32 * 1024;         // 單次同步最大資料量
const STALE_MS = 12 * 3600 * 1000;  // 超過 12 小時仍未送出的提醒直接略過
const IDLE_DAYS = 180;              // 半年沒開過禮勤的裝置自動刪除
const PUSH_HOSTS = [/\.googleapis\.com$/, /\.push\.apple\.com$/, /\.mozilla\.com$/, /\.mozaws\.net$/, /\.notify\.windows\.com$/];

const SITE_ORIGIN = new URL(SITE).origin;

/* ---------------- 共用工具 ---------------- */
const b64u = (buf) => {
  let s = '';
  new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64u = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)), (c) => c.charCodeAt(0));
const enc = (s) => new TextEncoder().encode(s);

function cors(req) {
  const o = req.headers.get('Origin') || '';
  const ok = o === SITE_ORIGIN || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return {
    'Access-Control-Allow-Origin': ok ? o : SITE_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (req, data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) },
});

/* ---------------- 資料庫 ---------------- */
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, times TEXT NOT NULL, next_at INTEGER, updated INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS devices_next ON devices(next_at)'),
  ]);
  schemaReady = true;
}

// VAPID 金鑰：第一次執行時自動產生並保存在你自己的 D1 資料庫（不需要手動設定）
let vapidCache = null;
async function getVapid(db) {
  if (vapidCache) return vapidCache;
  let row = await db.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
    await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)").bind(JSON.stringify({ jwk, pub })).run();
    row = await db.prepare("SELECT v FROM meta WHERE k = 'vapid'").first();
  }
  const { jwk, pub } = JSON.parse(row.v);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidCache = { key, pub };
  return vapidCache;
}

export const getVapidForTest = (db) => ensureSchema(db).then(() => getVapid(db));

/* ---------------- Web Push（不含內容的喚醒訊息） ---------------- */
async function vapidJWT(endpoint, vapid, now) {
  const header = b64u(enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 3600, sub: SITE })));
  const data = `${header}.${claims}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, vapid.key, enc(data));
  return `${data}.${b64u(sig)}`;
}

export async function sendPush(endpoint, vapid, now = Date.now(), fetchImpl = fetch) {
  const jwt = await vapidJWT(endpoint, vapid, now);
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${jwt}, k=${vapid.pub}`, TTL: '43200', Urgency: 'high' },
    body: '',
  });
  return res.status;
}

function validEndpoint(s) {
  if (typeof s !== 'string' || s.length > 1000) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch { return false; }
}

function cleanTimes(arr, now) {
  if (!Array.isArray(arr)) return null;
  const max = now + 400 * 86400000;
  const set = new Set();
  for (const t of arr) if (Number.isFinite(t) && t > now - 60000 && t < max) set.add(Math.floor(t));
  return [...set].sort((a, b) => a - b).slice(0, MAX_TIMES);
}

/* ---------------- 每分鐘：送出到期的提醒 ---------------- */
export async function runDue(env, now = Date.now(), fetchImpl = fetch) {
  const db = env.DB;
  await ensureSchema(db);
  const { results } = await db.prepare('SELECT id, endpoint, times FROM devices WHERE next_at IS NOT NULL AND next_at <= ? LIMIT 500').bind(now).all();
  if (!results.length) return { sent: 0, removed: 0 };
  const vapid = await getVapid(db);
  const stmts = [];
  let sent = 0, removed = 0;
  await Promise.all(results.map(async (d) => {
    let times = [];
    try { times = JSON.parse(d.times); } catch {}
    const due = times.filter((t) => t <= now);
    const rest = times.filter((t) => t > now);
    if (due.some((t) => t > now - STALE_MS)) {
      let status = 0;
      try { status = await sendPush(d.endpoint, vapid, now, fetchImpl); } catch (e) { console.log('push error', e && e.message); }
      if (status === 404 || status === 410) { // 手機已取消訂閱或刪除 App
        stmts.push(db.prepare('DELETE FROM devices WHERE id = ?').bind(d.id));
        removed++;
        return;
      }
      if (status >= 200 && status < 300) sent++;
      else console.log('push status', status, new URL(d.endpoint).hostname);
    }
    stmts.push(db.prepare('UPDATE devices SET times = ?, next_at = ? WHERE id = ?').bind(JSON.stringify(rest), rest.length ? rest[0] : null, d.id));
  }));
  if (stmts.length) await db.batch(stmts);
  return { sent, removed };
}

async function cleanup(env, now) {
  await env.DB.prepare('DELETE FROM devices WHERE updated < ?').bind(now - IDLE_DAYS * 86400000).run();
}

/* ---------------- 網頁呼叫的 API ---------------- */
export async function handle(req, env, now = Date.now()) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  const url = new URL(req.url);
  const db = env.DB;
  if (!db) return json(req, { error: '尚未綁定 D1 資料庫（名稱需為 DB）' }, 500);
  await ensureSchema(db);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/key')) {
    const vapid = await getVapid(db);
    return json(req, { app: 'liqin-push', key: vapid.pub });
  }

  if (req.method === 'POST' && (url.pathname === '/sync' || url.pathname === '/remove')) {
    const len = Number(req.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) return json(req, { error: 'too large' }, 413);
    const text = await req.text();
    if (text.length > MAX_BODY) return json(req, { error: 'too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json(req, { error: 'bad json' }, 400); }
    if (!body || typeof body.id !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(body.id)) return json(req, { error: 'bad id' }, 400);

    if (url.pathname === '/remove') {
      await db.prepare('DELETE FROM devices WHERE id = ?').bind(body.id).run();
      return json(req, { ok: true });
    }
    if (!validEndpoint(body.endpoint)) return json(req, { error: 'bad endpoint' }, 400);
    const times = cleanTimes(body.times, now);
    if (!times) return json(req, { error: 'bad times' }, 400);
    await db.prepare(`INSERT INTO devices (id, endpoint, times, next_at, updated) VALUES (?1, ?2, ?3, ?4, ?5)
      ON CONFLICT(id) DO UPDATE SET endpoint = ?2, times = ?3, next_at = ?4, updated = ?5`)
      .bind(body.id, body.endpoint, JSON.stringify(times), times.length ? times[0] : null, now).run();
    return json(req, { ok: true, count: times.length, next: times[0] || null });
  }

  return json(req, { error: 'not found' }, 404);
}

export default {
  async fetch(req, env) {
    try { return await handle(req, env); } catch (e) { return json(req, { error: String(e && e.message || e) }, 500); }
  },
  async scheduled(event, env, ctx) {
    const now = Date.now();
    ctx.waitUntil((async () => {
      await runDue(env, now);
      if (new Date(now).getUTCMinutes() === 0) await cleanup(env, now);
    })());
  },
};
