// 本機測試用：模擬 Cloudflare Worker（node tests/push-dev-server.mjs 8792）
// GET /tick 立即執行一次「每分鐘排程」，並真的送出推播
import http from 'node:http';
import { handle, runDue, sendPush, getVapidForTest } from '../push-server/worker.js';
import { makeD1 } from './d1-mock.mjs';

const port = Number(process.argv[2] || 8792);
const env = { DB: makeD1() };
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = 'http://localhost:' + port + req.url;
  let out;
  if (req.url.startsWith('/pushnow')) {
    // 不管時間，立即對所有裝置送出喚醒訊息（測試 Service Worker 的處理）
    const vapid = await getVapidForTest(env.DB);
    const rows = env.DB.raw.prepare('SELECT id, endpoint FROM devices').all();
    const st = await Promise.all(rows.map((d) => sendPush(d.endpoint, vapid)));
    out = new Response(JSON.stringify({ devices: rows.length, status: st }), { headers: { 'Content-Type': 'application/json' } });
  } else if (req.url.startsWith('/tick')) {
    const r = await runDue(env, Date.now(), async (u, init) => {
      const resp = await fetch(u, init);
      console.log('push →', new URL(u).hostname, resp.status, (await resp.clone().text()).slice(0, 200));
      return resp;
    });
    const rows = env.DB.raw.prepare('SELECT id, next_at, times FROM devices').all();
    out = new Response(JSON.stringify({ ...r, rows }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
  } else {
    out = await handle(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
  }
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(port, () => console.log('push dev server on', port));
