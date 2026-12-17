// 推播伺服器自動測試：node tests/push-server-test.mjs
import { handle, runDue } from '../push-server/worker.js';
import { makeD1 } from './d1-mock.mjs';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('✓', name); } else { fail++; console.log('✗', name); } };

const env = { DB: makeD1() };
const ORIGIN = 'https://a0930105552-bot.github.io';
const call = (path, body, method = 'POST', now) => handle(new Request('https://liqin-push.example.workers.dev' + path, {
  method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}), env, now);

const fromB64u = (s) => Uint8Array.from(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));

// 1) 公鑰
const k1 = await (await call('/key', null, 'GET')).json();
const k2 = await (await call('/key', null, 'GET')).json();
ok(k1.key && fromB64u(k1.key).length === 65 && fromB64u(k1.key)[0] === 4, '產生 P-256 公鑰（65 bytes）');
ok(k1.key === k2.key, '公鑰固定不變');
const pubKey = await crypto.subtle.importKey('raw', fromB64u(k1.key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

// 2) 同步驗證
const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const id = 'dev_' + 'a'.repeat(20);
const ep = 'https://fcm.googleapis.com/fcm/send/abc123';
let r = await call('/sync', { id, endpoint: ep, times: [T0 + 120000, T0 + 60000, T0 + 60000, T0 - 3600000, 'x'] }, 'POST', T0);
let j = await r.json();
ok(r.status === 200 && j.count === 2 && j.next === T0 + 60000, '同步：去重、排序、過濾過去時間與無效值');
ok(r.headers.get('Access-Control-Allow-Origin') === ORIGIN, 'CORS 只允許禮勤網址');
r = await call('/sync', { id, endpoint: 'https://evil.example.com/x', times: [] }, 'POST', T0);
ok(r.status === 400, '拒絕非推播服務的位址');
r = await call('/sync', { id: 'short', endpoint: ep, times: [] }, 'POST', T0);
ok(r.status === 400, '拒絕格式錯誤的裝置代號');
r = await call('/sync', { id, endpoint: ep, times: Array.from({ length: 1000 }, (_, i) => T0 + (i + 1) * 60000) }, 'POST', T0);
ok((await r.json()).count === 300, '每台裝置最多 300 個提醒時間');
r = await call('/sync', { id, endpoint: ep, times: [T0 + 60000, T0 + 120000] }, 'POST', T0);
const stored = env.DB.raw.prepare('SELECT * FROM devices').all();
ok(stored.length === 1 && Object.keys(stored[0]).sort().join() === 'endpoint,id,next_at,times,updated', '伺服器只存：代號、推播位址、時間點');

// 3) 每分鐘排程
const sentTo = [];
const fakeFetch = async (url, init) => {
  sentTo.push({ url, init });
  return new Response(null, { status: 201 });
};
let res = await runDue(env, T0 + 30000, fakeFetch);
ok(res.sent === 0 && sentTo.length === 0, '時間未到不送出');
res = await runDue(env, T0 + 61000, fakeFetch);
ok(res.sent === 1 && sentTo.length === 1, '時間到送出一次');
res = await runDue(env, T0 + 90000, fakeFetch);
ok(sentTo.length === 1, '同一個提醒不重複送出');

// 驗證送出的推播格式與 VAPID 簽章
const { url, init } = sentTo[0];
const auth = init.headers.Authorization;
const m = /^vapid t=([^,]+), k=(.+)$/.exec(auth);
const [h, c, sig] = m[1].split('.');
const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, fromB64u(sig), new TextEncoder().encode(`${h}.${c}`));
ok(valid, 'VAPID 簽章正確');
ok(claims.aud === 'https://fcm.googleapis.com' && claims.sub === 'https://a0930105552-bot.github.io/liqin/' && claims.exp - (T0 + 61000) / 1000 <= 3600, 'VAPID 內容（aud／sub／exp）正確');
ok(m[2] === k1.key && init.headers.TTL && init.body === '', '空內容推播（不含任何訂單資料）');

res = await runDue(env, T0 + 121000, fakeFetch);
ok(sentTo.length === 2 && env.DB.raw.prepare('SELECT next_at FROM devices').get().next_at === null, '第二個提醒送出後清空');

// 4) 手機取消訂閱 → 伺服器自動刪除
await call('/sync', { id, endpoint: ep, times: [T0 + 200000] }, 'POST', T0 + 130000);
res = await runDue(env, T0 + 201000, async () => new Response(null, { status: 410 }));
ok(res.removed === 1 && env.DB.raw.prepare('SELECT COUNT(*) n FROM devices').get().n === 0, '推播位址失效時自動刪除裝置');

// 5) 太久以前的提醒（例如伺服器停擺）不補送
await call('/sync', { id, endpoint: ep, times: [T0 + 300000] }, 'POST', T0 + 200000);
const before = sentTo.length;
await runDue(env, T0 + 300000 + 13 * 3600000, fakeFetch);
ok(sentTo.length === before, '超過 12 小時的提醒不補送');

// 6) 刪除
await call('/sync', { id, endpoint: ep, times: [T0 + 900000] }, 'POST', T0);
await call('/remove', { id }, 'POST', T0);
ok(env.DB.raw.prepare('SELECT COUNT(*) n FROM devices').get().n === 0, '關閉背景推播時刪除裝置資料');

console.log(`\n${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
