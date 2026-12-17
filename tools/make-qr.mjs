// 產生禮勤網址的 QR Code（SVG + PNG），可直接列印或傳給同業
// 用法：node tools/make-qr.mjs https://你的帳號.github.io/liqin/ [輸出資料夾]
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { qrMatrix, qrSVG } from '../js/qr.js';

const url = process.argv[2];
const outDir = process.argv[3] || 'qrcode';
if (!url) { console.error('請提供網址，例如：node tools/make-qr.mjs https://帳號.github.io/liqin/'); process.exit(1); }

function crc32(buf) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; }
  return ~c >>> 0;
}
function png(matrix, scale = 12, margin = 4) {
  const n = (matrix.length + margin * 2) * scale;
  const raw = Buffer.alloc((n + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n + 1)] = 0;
    for (let x = 0; x < n; x++) {
      const mx = Math.floor(x / scale) - margin, my = Math.floor(y / scale) - margin;
      const on = my >= 0 && my < matrix.length && mx >= 0 && mx < matrix.length && matrix[my][mx];
      raw[y * (n + 1) + 1 + x] = on ? 0x2E : 0xFF;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'liqin-qrcode.svg'), qrSVG(url));
writeFileSync(join(outDir, 'liqin-qrcode.png'), png(qrMatrix(url)));
console.log(`已產生：${join(outDir, 'liqin-qrcode.svg')}、${join(outDir, 'liqin-qrcode.png')}\n網址：${url}`);
