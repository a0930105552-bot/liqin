// 用 Node 內建 SQLite 模擬 Cloudflare D1（只實作推播伺服器用到的部分）
import { DatabaseSync } from 'node:sqlite';

export function makeD1(file = ':memory:') {
  const db = new DatabaseSync(file);
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    async first() { return db.prepare(sql).get(...args) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { db.prepare(sql).run(...args); return { success: true }; },
    _exec() { return db.prepare(sql).run(...args); },
  });
  return {
    prepare: (sql) => wrap(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { list.forEach((s) => s._exec()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
      return list.map(() => ({ success: true }));
    },
    raw: db,
  };
}
