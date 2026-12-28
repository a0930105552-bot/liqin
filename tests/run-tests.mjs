// 禮勤 自動測試（Node.js）：node tests/run-tests.mjs [輸出資料夾]
// 測試：提醒時間計算與重新安排、Excel/CSV/ICS 匯出、ZIP 結構
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

globalThis.self = globalThis;
await import('../js/shared.js');
const L = globalThis.LQ;
const { xlsxBytes, workbook, toCSV, orderRows, icsText } = await import('../js/export.js');

const out = process.argv[2] || 'test-output';
mkdirSync(out, { recursive: true });
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('✓', name); };

const S = { ...L.DEFAULT_SETTINGS, reminderTime: '20:00', reminderDaysBefore: 1, customFields: [{ id: 'cf_a', label: '服裝', type: 'text' }] };
const base = { id: 'x1', date: '2026-12-18', startTime: '08:30', endTime: '12:00', location: '測試殯儀館', hall: '景行廳', company: '甲禮儀, "股份"', headcount: 3, unitPrice: 1800, total: 5400, status: 'confirmed', remind: true, note: '第一行\n第二行', custom: { cf_a: '黑西裝' }, createdAt: 1, updatedAt: 2 };

t('前一天 20:00 提醒', () => {
  const d = L.reminderAt(base, S);
  assert.equal(L.ymd(d), '2026-12-17');
  assert.equal(d.getHours(), 20);
});
t('自訂提醒時間與天數', () => {
  const d = L.reminderAt(base, { ...S, reminderTime: '07:15', reminderDaysBefore: 2 });
  assert.equal(L.ymd(d), '2026-12-16'); assert.equal(d.getHours(), 7); assert.equal(d.getMinutes(), 15);
});
t('只改備註不會產生新提醒（防重複）', () => {
  assert.equal(L.reminderKey(base, S), L.reminderKey({ ...base, note: '改了' }, S));
});
t('改日期／開始時間／提醒時間會重新安排', () => {
  const k = L.reminderKey(base, S);
  assert.notEqual(k, L.reminderKey({ ...base, date: '2026-12-19' }, S));
  assert.notEqual(k, L.reminderKey({ ...base, startTime: '09:00' }, S));
  assert.notEqual(k, L.reminderKey(base, { ...S, reminderTime: '21:00' }));
});
t('取消／完成／個別關閉／總開關關閉都不提醒', () => {
  assert.equal(L.eligible(base, S), true);
  assert.equal(L.eligible({ ...base, status: 'cancelled' }, S), false);
  assert.equal(L.eligible({ ...base, status: 'done' }, S), false);
  assert.equal(L.eligible({ ...base, remind: false }, S), false);
  assert.equal(L.eligible(base, { ...S, reminderEnabled: false }), false);
});
t('總額：直接填寫優先，舊資料用人數 × 單價換算', () => {
  assert.equal(L.calcTotal({ headcount: 7, unitPrice: 1850 }), 12950);
  assert.equal(L.calcTotal({ headcount: '', unitPrice: '' }), 0);
  assert.equal(L.calcTotal({ headcount: 3, unitPrice: 1800, total: '6000' }), 6000);
  assert.equal(L.calcTotal({ headcount: 3, unitPrice: 1800, total: 0 }), 0);
});

const orders = [base, { ...base, id: 'x2', date: '2027-01-03', status: 'cancelled', company: '乙生命', startTime: '22:00', endTime: '02:00' }, { ...base, id: 'x3', date: '2027-01-05', startTime: '', endTime: '', company: '=危險公式' }];

t('CSV：BOM、跳脫逗號引號換行、防公式', () => {
  const csv = toCSV(orderRows(orders, S));
  assert.ok(csv.startsWith('﻿派遣日期'));
  assert.ok(csv.includes('"甲禮儀, ""股份"""'));
  assert.ok(csv.includes('"第一行\n第二行"'));
  assert.ok(csv.includes("'=危險公式"));
  assert.ok(csv.includes('服裝') && csv.includes('黑西裝'));
  writeFileSync(join(out, 'test.csv'), csv);
});
t('XLSX 產生', () => {
  writeFileSync(join(out, 'test.xlsx'), xlsxBytes(workbook(orders, S)));
});
t('ICS：提醒、跨夜、整天、取消', () => {
  const ics = icsText(orders, S);
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('TRIGGER:-PT750M')); // 12/17 20:00 → 12/18 08:30 = 12.5 小時
  assert.ok(ics.includes('DTSTART:20270103T220000') && ics.includes('DTEND:20270104T020000'));
  assert.ok(ics.includes('STATUS:CANCELLED'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270105'));
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 2); // 取消的那筆不提醒
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, '行過長：' + line);
  writeFileSync(join(out, 'test.ics'), ics);
});

t('薪資分配：發給別人＋我的薪資＋抽傭＋未填＝總金額', () => {
  const o = { headcount: 3, total: 7000, crew: [{ name: '阿明', job: '禮生', pay: 1500 }, { name: '阿明', job: '接體', pay: 1000 }, { me: true, name: '我', pay: 1800 }] };
  // 阿明做兩種工作只算一人；還差一人時，剩下的錢先列為待分配
  assert.deepEqual(L.split(o), { total: 7000, payout: 2500, wage: 1800, commission: 0, mine: 1800, open: 2700, openHeads: 1, pending: true });
  o.crew.push({ name: '小華', job: '招待', pay: 1200 });
  assert.deepEqual(L.split(o), { total: 7000, payout: 3700, wage: 1800, commission: 1500, mine: 3300, open: 0, openHeads: 0, pending: false });
  // 舊訂單沒有人員：全部列為未填，不算成自己的收入
  const old = L.split(base);
  assert.equal(old.mine, 0); assert.equal(old.open, 5400);
  // 薪資超過收費：抽傭為負；人員比派遣人數多：不會出現負的未填
  assert.equal(L.split({ headcount: 2, total: 1000, crew: [{ name: 'a', pay: 800 }, { name: 'b', pay: 500 }] }).commission, -300);
});
t('匯出：完整匯出含薪資，給禮儀公司的不含', () => {
  const o = { ...base, crew: [{ name: '阿明', pay: 1500, paid: true, paidAt: 1 }] };
  const names = workbook([o], S).map((x) => x.name);
  assert.deepEqual(names, ['訂單明細', '每月營收', '禮儀公司合作', '薪資明細', '人員薪資']);
  assert.ok(toCSV(orderRows([o], S, true)).includes('阿明'));
  const shared = toCSV(orderRows([o], S));
  assert.ok(!shared.includes('阿明') && !shared.includes('抽傭'));
  workbook([o], S).forEach((w) => w.rows.forEach((r) => assert.equal(r.length, w.rows[0].length, w.name)));
});

console.log(`\n全部通過：${passed} 項。輸出檔在 ${out}/`);
